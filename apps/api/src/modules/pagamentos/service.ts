import type { Pagamento, Prisma, PrismaClient } from '@prisma/client';
import { descreverParte, formatarBRL, lerConfiguracoesTenant, MOTIVO_BLOQUEIO_VENCIMENTO, resumirRecebimento, type BaixaManualInput, type CobrarInput, type ParteRecebimento } from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import { BusinessRuleError, ConflictError, ExternalServiceError, ForbiddenError, NotFoundError } from '@/lib/errors';
import { forTenant, type TenantTx } from '@/lib/prisma';
import type { EventBus } from '@/lib/events';
import { PaymentGatewayError, type PaymentGateway, type EventoPagamento } from '@/integrations/payment';
import type { NotificationService } from '@/integrations/notification';
import { registrarAuditoria, type AuditContext } from '@/modules/audit/audit.service';
import type { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { avisarEquipe } from '@/modules/alertas/equipe';

export interface PagamentoDeps {
  prisma: PrismaClient;
  /** Gateway fixo, ou um por empresa (Configurações → Integrações). */
  gateway: PaymentGateway | ((tenantId: string) => Promise<PaymentGateway>);
  notifier: NotificationService;
  events: EventBus;
  bloqueio: BloqueioService;
  log: FastifyBaseLogger;
}

const json = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as Prisma.InputJsonValue;

/** Recalcula `Locacao.statusPagamento` a partir dos pagamentos dela. */
export async function recalcularStatusPagamentoLocacao(tx: TenantTx, tenantId: string, locacaoId: string, agora = new Date()) {
  const pags = await tx.pagamento.findMany({ where: { locacaoId, tenantId }, select: { status: true, vencimento: true } });
  const abertos = pags.filter((p) => p.status === 'PENDENTE' || p.status === 'ATRASADO');
  const status = abertos.some((p) => p.status === 'ATRASADO' || p.vencimento < agora)
    ? 'ATRASADO'
    : abertos.length
      ? 'PENDENTE'
      : pags.some((p) => p.status === 'PAGO')
        ? 'PAGO'
        : pags.every((p) => p.status === 'ESTORNADO')
          ? 'ESTORNADO'
          : 'CANCELADO';
  const loc = await tx.locacao.update({ where: { id: locacaoId, tenantId }, data: { statusPagamento: status } });
  // Renovação com aditivo assinado só passa a valer quando o pagamento é confirmado.
  if (status === 'PAGO' && loc.status === 'PENDENTE_PAGAMENTO') {
    await tx.locacao.update({ where: { id: locacaoId, tenantId }, data: { status: 'ATIVA' } });
    await registrarAuditoria(tx, { tenantId, usuarioId: null }, { acao: 'RENOVACAO_ATIVADA', entidade: 'Locacao', entidadeId: locacaoId, antes: { status: 'PENDENTE_PAGAMENTO' }, depois: { status: 'ATIVA', motivo: 'Pagamento confirmado' } });
  }
  return status;
}

export class PagamentoService {
  constructor(private readonly d: PagamentoDeps) {}

  private async gw(tenantId: string): Promise<PaymentGateway> {
    return typeof this.d.gateway === 'function' ? this.d.gateway(tenantId) : this.d.gateway;
  }

  private db(tenantId: string) {
    return forTenant(this.d.prisma, tenantId);
  }

  private async carregar(tenantId: string, pagamentoId: string) {
    const p = await this.db(tenantId).pagamento.findFirst({
      where: { id: pagamentoId, tenantId },
      include: {
        locacao: { select: { id: true, clienteId: true, motoId: true, moto: { select: { nome: true, cor: true, chassi: true, modelo: true } } } },
        reserva: { select: { id: true, clienteId: true, motoId: true } },
      },
    });
    if (!p) throw new NotFoundError('Pagamento', { id: pagamentoId });
    return p;
  }

  /** Garante o cliente no gateway e devolve o customer id. */
  private async garantirClienteGateway(tenantId: string, clienteId: string): Promise<string> {
    const db = this.db(tenantId);
    const user = await db.user.findFirst({ where: { id: clienteId, tenantId }, include: { clienteProfile: true } });
    if (!user) throw new NotFoundError('Cliente');
    if (!user.cpf) throw new BusinessRuleError('Cliente sem CPF cadastrado', 'CPF_AUSENTE');
    const perfil = user.clienteProfile;
    if (perfil?.gatewayCustomerId) return perfil.gatewayCustomerId;
    const id = await (await this.gw(tenantId)).upsertCliente({
      referencia: user.id,
      nome: user.nome,
      email: user.email,
      cpf: user.cpf,
      telefone: user.telefone,
      endereco:
        perfil?.logradouro && perfil.numero && perfil.bairro && perfil.cidade && perfil.uf && perfil.cep
          ? { logradouro: perfil.logradouro, numero: perfil.numero, complemento: perfil.complemento, bairro: perfil.bairro, cidade: perfil.cidade, uf: perfil.uf, cep: perfil.cep }
          : null,
    });
    if (perfil) await db.clienteProfile.update({ where: { id: perfil.id, tenantId }, data: { gatewayCustomerId: id } });
    return id;
  }

  /**
   * Gera a cobrança no gateway (PIX/boleto/cartão). Cartão aprovado na hora já confirma o pagamento.
   */
  async cobrar(tenantId: string, pagamentoId: string, input: CobrarInput, solicitante: { userId: string; role: string }, audit: AuditContext) {
    const p = await this.carregar(tenantId, pagamentoId);
    const clienteId = p.locacao?.clienteId ?? p.reserva?.clienteId;
    if (!clienteId) throw new BusinessRuleError('Pagamento sem cliente vinculado');
    if (solicitante.role === 'CLIENTE' && solicitante.userId !== clienteId) throw new NotFoundError('Pagamento', { id: pagamentoId });
    if (p.status !== 'PENDENTE' && p.status !== 'ATRASADO') throw new ConflictError(`Pagamento está ${p.status}`, 'PAGAMENTO_NAO_COBRAVEL');

    // PIX/boleto ainda válidos são reaproveitados (evita cobranças duplicadas).
    if (input.metodo !== 'CARTAO' && p.gatewayChargeId && p.metodo === input.metodo && p.cobrancaExpiraEm && p.cobrancaExpiraEm > new Date()) {
      return p;
    }

    const db = this.db(tenantId);
    const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
    const cfg = lerConfiguracoesTenant(tenant?.configuracoes);
    const customerId = await this.garantirClienteGateway(tenantId, clienteId);

    let gatewayCardId: string | undefined;
    if (input.metodo === 'CARTAO') {
      if (input.cartaoId) {
        const cartao = await db.cartaoSalvo.findFirst({ where: { id: input.cartaoId, userId: clienteId, tenantId, deletedAt: null } });
        if (!cartao) throw new NotFoundError('Cartão');
        gatewayCardId = cartao.gatewayCardId;
      } else if (input.cardToken && input.salvarCartao) {
        const c = await this.salvarCartao(tenantId, clienteId, input.cardToken);
        gatewayCardId = c.gatewayCardId;
      }
    }

    const cliente = await db.user.findFirstOrThrow({ where: { id: clienteId, tenantId } });
    let cobranca;
    try {
      cobranca = await (await this.gw(tenantId)).criarCobranca({
        referencia: p.id,
        valorCentavos: p.valorCentavos,
        descricao: p.descricao ?? `Mobloc — ${p.tipo.toLowerCase()} ${p.locacao?.moto.modelo ?? ''}`.trim(),
        metodo: input.metodo,
        cliente: { referencia: cliente.id, nome: cliente.nome, email: cliente.email, cpf: cliente.cpf ?? '', telefone: cliente.telefone },
        gatewayCustomerId: customerId,
        vencimento: p.vencimento > new Date() ? p.vencimento : new Date(Date.now() + 2 * 86_400_000),
        pixExpiraEmSegundos: cfg.pixExpiraHoras * 3600,
        cardToken: gatewayCardId ? undefined : input.cardToken,
        gatewayCardId,
        parcelas: input.parcelas,
        metadata: { tenantId, ...(p.locacaoId ? { locacaoId: p.locacaoId } : {}) },
      });
    } catch (err) {
      if (err instanceof PaymentGatewayError) {
        this.d.log.warn({ err, pagamentoId }, 'Gateway recusou a criação da cobrança');
        throw new ExternalServiceError(`Não foi possível gerar a cobrança: ${err.message}`, 'GATEWAY_ERRO', { status: err.status });
      }
      throw err;
    }

    const atualizado = await db.pagamento.update({
      where: { id: p.id, tenantId },
      data: {
        metodo: input.metodo,
        gatewayId: cobranca.gatewayOrderId,
        gatewayChargeId: cobranca.gatewayChargeId,
        gatewayPayload: json(cobranca.raw),
        pixQrCode: cobranca.pix?.qrCode ?? null,
        pixQrCodeUrl: cobranca.pix?.qrCodeUrl ?? null,
        boletoUrl: cobranca.boleto?.url ?? cobranca.boleto?.pdf ?? null,
        boletoLinhaDigitavel: cobranca.boleto?.linhaDigitavel ?? null,
        cobrancaExpiraEm: cobranca.pix?.expiraEm ?? null,
      },
    });
    await registrarAuditoria(db, audit, { acao: 'COBRANCA_GERADA', entidade: 'Pagamento', entidadeId: p.id, depois: { metodo: input.metodo, gatewayOrderId: cobranca.gatewayOrderId, status: cobranca.status } });

    if (cobranca.status === 'PAGO') return this.confirmar(tenantId, p.id, { valorPagoCentavos: p.valorCentavos, pagoEm: new Date(), origem: 'GATEWAY' });
    if (cobranca.status === 'FALHOU') {
      throw new BusinessRuleError(`Pagamento recusado: ${cobranca.mensagem ?? 'transação não autorizada'}`, 'PAGAMENTO_RECUSADO');
    }
    return atualizado;
  }

  /**
   * Confirma um pagamento (webhook, cartão aprovado ou baixa manual). Idempotente.
   * Efeitos: locação/reserva atualizadas, notificação ao cliente e desbloqueio
   * automático se a moto estava bloqueada por inadimplência e não restam atrasos.
   */
  async confirmar(
    tenantId: string,
    pagamentoId: string,
    info: { valorPagoCentavos?: number | null; pagoEm?: Date | null; origem: 'GATEWAY' | 'MANUAL'; metodo?: Pagamento['metodo']; observacao?: string; usuarioId?: string | null; partes?: Array<ParteRecebimento & { trocoCentavos: number | null }> },
  ) {
    const db = this.db(tenantId);
    const p = await this.carregar(tenantId, pagamentoId);
    if (p.status === 'PAGO') return p;
    if (p.status === 'ESTORNADO' || p.status === 'CANCELADO') {
      this.d.log.error({ pagamentoId, status: p.status }, 'Pagamento confirmado no gateway mas está estornado/cancelado aqui — conciliar manualmente');
      return p;
    }
    const pagoEm = info.pagoEm ?? new Date();
    const atualizado = await db.$transaction(async (tx) => {
      const pg = await tx.pagamento.update({
        where: { id: p.id, tenantId },
        data: {
          status: 'PAGO',
          pagoEm,
          valorPagoCentavos: info.valorPagoCentavos ?? p.valorCentavos,
          ...(info.metodo ? { metodo: info.metodo } : {}),
          ...(info.origem === 'MANUAL' ? { baixaManualPorId: info.usuarioId ?? null, observacao: info.observacao ?? null } : {}),
        },
      });
      if (info.partes?.length) {
        await tx.pagamentoParte.createMany({
          data: info.partes.map((pt) => ({
            tenantId,
            pagamentoId: p.id,
            metodo: pt.metodo,
            valorCentavos: pt.valorCentavos,
            tipoCartao: pt.metodo === 'CARTAO' ? (pt.tipoCartao ?? null) : null,
            parcelas: pt.metodo === 'CARTAO' ? (pt.tipoCartao === 'DEBITO' ? 1 : (pt.parcelas ?? 1)) : null,
            bandeira: pt.metodo === 'CARTAO' ? (pt.bandeira || null) : null,
            autorizacao: pt.autorizacao || null,
            valorRecebidoCentavos: pt.metodo === 'DINHEIRO' ? (pt.valorRecebidoCentavos ?? null) : null,
            trocoCentavos: pt.trocoCentavos,
            registradoPorId: info.usuarioId ?? null,
          })),
        });
      }
      if (p.locacaoId) await recalcularStatusPagamentoLocacao(tx, tenantId, p.locacaoId);
      if (p.reservaId) {
        const reserva = await tx.reserva.findFirst({ where: { id: p.reservaId, tenantId } });
        if (reserva?.status === 'AGUARDANDO_PAGAMENTO') {
          const cfg = lerConfiguracoesTenant((await tx.tenant.findUnique({ where: { id: tenantId } }))?.configuracoes);
          // Reserva do app mantém o prazo curto de retirada; a da equipe passa a valer por `reservaHoras`.
          await tx.reserva.update({ where: { id: reserva.id, tenantId }, data: { status: 'CONFIRMADA', ...(reserva.peloApp ? {} : { expiraEm: new Date(Date.now() + cfg.reservaHoras * 3_600_000) }) } });
        }
      }
      await registrarAuditoria(tx, { tenantId, usuarioId: info.usuarioId ?? null }, {
        acao: info.origem === 'MANUAL' ? 'PAGAMENTO_BAIXA_MANUAL' : 'PAGAMENTO_CONFIRMADO',
        entidade: 'Pagamento',
        entidadeId: p.id,
        antes: { status: p.status },
        depois: { status: 'PAGO', pagoEm, valor: info.valorPagoCentavos ?? p.valorCentavos, observacao: info.observacao, ...(info.partes?.length ? { formas: info.partes.map((pt) => `${descreverParte(pt)}: ${formatarBRL(pt.valorCentavos)}${pt.autorizacao ? ` · NSU ${pt.autorizacao}` : ''}`) } : {}) },
      });
      return pg;
    });

    const clienteId = p.locacao?.clienteId ?? p.reserva?.clienteId ?? null;
    this.d.events.emit('pagamento.confirmado', { tenantId, pagamentoId: p.id, locacaoId: p.locacaoId, clienteId });
    if (clienteId) {
      await this.d.notifier
        .notificar({ tenantId, userId: clienteId, tipo: 'PAGAMENTO_CONFIRMADO', titulo: 'Pagamento confirmado ✅', corpo: 'Recebemos seu pagamento. Obrigado!', dados: { pagamentoId: p.id }, chaveDedupe: `pago:${p.id}` })
        .catch((err) => this.d.log.warn({ err }, 'Falha ao notificar pagamento'));
    }
    await this.avisarEquipeRecebido(tenantId, p.id, clienteId, info);
    if (p.locacao) await this.desbloquearSeQuitado(tenantId, p.locacao.id, p.locacao.motoId);
    return atualizado;
  }

  /** Sino do painel: todo recebimento aparece para a equipe; o aviso "PIX para conferir" desse pagamento se fecha. */
  private async avisarEquipeRecebido(tenantId: string, pagamentoId: string, clienteId: string | null, info: { origem: 'GATEWAY' | 'MANUAL'; usuarioId?: string | null; metodo?: Pagamento['metodo'] }) {
    try {
      const db = this.db(tenantId);
      await db.alerta.updateMany({ where: { tenantId, tipo: 'PAGAMENTO_INFORMADO', resolvido: false, dados: { path: ['pagamentoId'], equals: pagamentoId } }, data: { resolvido: true, resolvidoEm: new Date() } });
      const pg = await db.pagamento.findFirst({ where: { id: pagamentoId, tenantId }, select: { valorPagoCentavos: true, valorCentavos: true, metodo: true, tipo: true, locacaoId: true } });
      const cliente = clienteId ? await db.user.findFirst({ where: { id: clienteId, tenantId }, select: { nome: true } }) : null;
      if (!pg) return;
      const quem = info.origem === 'MANUAL' ? 'baixa no balcão' : pg.metodo === 'CARTAO' ? 'cartão aprovado' : 'confirmado automaticamente';
      await avisarEquipe(db, { events: this.d.events, notifier: this.d.notifier }, {
        tenantId,
        tipo: 'PAGAMENTO_RECEBIDO',
        severidade: 'INFO',
        mensagem: `Pagamento recebido: ${formatarBRL(pg.valorPagoCentavos ?? pg.valorCentavos)} de ${cliente?.nome ?? 'cliente'} (${quem}).`,
        dados: { pagamentoId, locacaoId: pg.locacaoId, clienteId },
        link: pg.locacaoId ? `/painel/locacoes/${pg.locacaoId}` : '/painel/financeiro',
        autorId: info.origem === 'MANUAL' ? (info.usuarioId ?? null) : null,
        titulo: 'Pagamento recebido',
      });
    } catch (err) {
      this.d.log.warn({ err, pagamentoId }, 'Alerta de pagamento recebido não criado');
    }
  }

  private async desbloquearSeQuitado(tenantId: string, locacaoId: string, motoId: string) {
    const db = this.db(tenantId);
    const emAtraso = await db.pagamento.count({ where: { locacaoId, tenantId, status: { in: ['ATRASADO', 'PENDENTE'] }, vencimento: { lt: new Date() } } });
    if (emAtraso > 0) return;
    // A locação voltou a valer? (renovação paga e assinada). Sem isso, o bloqueio por vencimento continua.
    const vigente = (await db.locacao.count({ where: { motoId, tenantId, status: 'ATIVA', dataFim: { gt: new Date() }, deletedAt: null } })) > 0;
    const motivosLiberados = (motivo: string) => motivo.toLowerCase().includes('inadimpl') || (vigente && motivo.startsWith(MOTIVO_BLOQUEIO_VENCIMENTO));

    // Cancela bloqueios automáticos ainda agendados (moto estava em movimento) cujo motivo foi resolvido.
    const agendados = await db.comandoRastreador.findMany({ where: { motoId, tenantId, status: 'AGENDADO', tipo: 'BLOQUEIO', origem: 'SISTEMA' }, select: { id: true, motivo: true } });
    const cancelar = agendados.filter((c) => motivosLiberados(c.motivo)).map((c) => c.id);
    if (cancelar.length) {
      await db.comandoRastreador.updateMany({ where: { id: { in: cancelar }, tenantId }, data: { status: 'FALHOU', respostaProvedor: { cancelado: 'Pagamento confirmado antes do envio' } } });
    }
    const aindaAgendado = agendados.length > cancelar.length;
    await db.alerta.updateMany({
      where: { motoId, tenantId, resolvido: false, tipo: { in: [...(aindaAgendado ? [] : ['BLOQUEIO_PENDENTE' as const]), 'INADIMPLENCIA', ...(vigente ? ['LOCACAO_VENCIDA' as const] : [])] } },
      data: { resolvido: true, resolvidoEm: new Date() },
    });
    const moto = await db.moto.findFirst({ where: { id: motoId, tenantId } });
    if (!moto?.bloqueada) return;
    // Só desbloqueia automaticamente o que o sistema bloqueou e cujo motivo foi resolvido (bloqueio manual fica).
    const ultimo = await db.comandoRastreador.findFirst({ where: { motoId, tenantId, tipo: 'BLOQUEIO', status: 'ENVIADO' }, orderBy: { criadoEm: 'desc' } });
    if (ultimo?.origem !== 'SISTEMA' || !motivosLiberados(ultimo.motivo)) return;
    const r = await this.d.bloqueio.executar({ tenantId, motoId, bloquear: false, motivo: 'Pagamento confirmado — desbloqueio automático', origem: 'SISTEMA', usuarioId: null });
    this.d.log.info({ motoId, resultado: r.resultado }, 'Desbloqueio automático após pagamento');
  }

  /**
   * Recebimento no balcão: uma ou várias formas (dinheiro com troco, PIX, cartão na maquininha com
   * crédito/débito e parcelas). A soma tem de fechar com o valor devido; diferença (desconto) só com observação.
   */
  async baixaManual(tenantId: string, pagamentoId: string, input: BaixaManualInput, usuarioId: string | null) {
    const p = await this.carregar(tenantId, pagamentoId);
    if (p.status === 'PAGO') throw new ConflictError('Este pagamento já foi recebido', 'PAGAMENTO_JA_PAGO');
    if (p.status === 'ESTORNADO' || p.status === 'CANCELADO') throw new ConflictError(`Pagamento está ${p.status.toLowerCase()}`, 'PAGAMENTO_NAO_RECEBIVEL');
    const partes: ParteRecebimento[] = input.partes?.length
      ? input.partes
      : [{ metodo: input.metodo!, valorCentavos: input.valorPagoCentavos ?? p.valorCentavos, ...(input.metodo === 'CARTAO' ? { tipoCartao: 'CREDITO' as const, parcelas: 1 } : {}) }];
    const r = resumirRecebimento(p.valorCentavos, partes);
    if (r.diferencaCentavos !== 0 && !input.observacao) {
      throw new BusinessRuleError(
        r.diferencaCentavos < 0
          ? `Faltam ${formatarBRL(-r.diferencaCentavos)} para fechar ${formatarBRL(p.valorCentavos)}. Para dar desconto, escreva o motivo na observação.`
          : `As formas somam ${formatarBRL(r.totalCentavos)}, mais que o devido (${formatarBRL(p.valorCentavos)}). Ajuste os valores ou explique na observação.`,
        'RECEBIMENTO_NAO_FECHA',
        { devido: p.valorCentavos, total: r.totalCentavos },
      );
    }
    return this.confirmar(tenantId, pagamentoId, {
      origem: 'MANUAL',
      usuarioId,
      metodo: r.metodo,
      valorPagoCentavos: r.totalCentavos,
      ...(input.pagoEm ? { pagoEm: input.pagoEm } : {}),
      ...(input.observacao ? { observacao: input.observacao } : {}),
      partes: partes.map((pt) => ({ ...pt, trocoCentavos: pt.metodo === 'DINHEIRO' && pt.valorRecebidoCentavos ? pt.valorRecebidoCentavos - pt.valorCentavos : null })),
    });
  }

  async estornar(tenantId: string, pagamentoId: string, input: { motivo: string; valorCentavos?: number }, audit: AuditContext) {
    const db = this.db(tenantId);
    const p = await this.carregar(tenantId, pagamentoId);
    if (p.status !== 'PAGO' && p.status !== 'PENDENTE' && p.status !== 'ATRASADO') throw new ConflictError(`Pagamento está ${p.status}`, 'PAGAMENTO_NAO_ESTORNAVEL');
    let resposta: unknown = null;
    if (p.gatewayChargeId) {
      try {
        const r = await (await this.gw(tenantId)).estornar(p.gatewayChargeId, input.valorCentavos);
        resposta = r.raw;
        if (!r.sucesso) throw new ExternalServiceError(`Gateway não confirmou o estorno (${r.status})`, 'ESTORNO_FALHOU');
      } catch (err) {
        if (err instanceof PaymentGatewayError) throw new ExternalServiceError(`Estorno recusado: ${err.message}`, 'ESTORNO_FALHOU');
        throw err;
      }
    }
    const novoStatus = p.status === 'PAGO' ? 'ESTORNADO' : 'CANCELADO';
    return db.$transaction(async (tx) => {
      const pg = await tx.pagamento.update({ where: { id: p.id, tenantId }, data: { status: novoStatus, estornadoEm: new Date(), observacao: input.motivo } });
      if (p.locacaoId) await recalcularStatusPagamentoLocacao(tx, tenantId, p.locacaoId);
      await registrarAuditoria(tx, audit, { acao: novoStatus === 'ESTORNADO' ? 'PAGAMENTO_ESTORNADO' : 'PAGAMENTO_CANCELADO', entidade: 'Pagamento', entidadeId: p.id, antes: { status: p.status }, depois: { status: novoStatus, motivo: input.motivo, valor: input.valorCentavos ?? p.valorCentavos, resposta } });
      return pg;
    });
  }

  async salvarCartao(tenantId: string, clienteId: string, cardToken: string) {
    const db = this.db(tenantId);
    const customerId = await this.garantirClienteGateway(tenantId, clienteId);
    const c = await (await this.gw(tenantId)).salvarCartao(customerId, cardToken);
    const temPrincipal = await db.cartaoSalvo.count({ where: { userId: clienteId, tenantId, deletedAt: null, principal: true } });
    return db.cartaoSalvo.upsert({
      where: { tenantId_gatewayCardId: { tenantId, gatewayCardId: c.gatewayCardId } },
      update: { deletedAt: null },
      create: { tenantId, userId: clienteId, gatewayCardId: c.gatewayCardId, bandeira: c.bandeira, ultimos4: c.ultimos4, validadeMes: c.validadeMes, validadeAno: c.validadeAno, principal: temPrincipal === 0 },
    });
  }

  async removerCartao(tenantId: string, clienteId: string, cartaoId: string) {
    const db = this.db(tenantId);
    const cartao = await db.cartaoSalvo.findFirst({ where: { id: cartaoId, userId: clienteId, tenantId, deletedAt: null } });
    if (!cartao) throw new NotFoundError('Cartão');
    const perfil = await db.clienteProfile.findFirst({ where: { userId: clienteId, tenantId } });
    if (perfil?.gatewayCustomerId) await (await this.gw(tenantId)).removerCartao(perfil.gatewayCustomerId, cartao.gatewayCardId).catch((err) => this.d.log.warn({ err }, 'Falha ao remover cartão no gateway'));
    await db.cartaoSalvo.update({ where: { id: cartao.id, tenantId }, data: { deletedAt: new Date() } });
  }

  /**
   * Processa um evento do webhook do gateway (idempotente por eventId).
   * Retorna o que foi feito, para log/resposta.
   */
  async processarWebhook(evento: EventoPagamento): Promise<string> {
    try {
      await this.d.prisma.eventoGateway.create({ data: { id: evento.eventId, tipo: evento.tipo, payload: json(evento.raw) } });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return 'DUPLICADO';
      throw err;
    }
    const pagamento = await this.d.prisma.pagamento.findFirst({
      where: {
        OR: [
          ...(evento.gatewayChargeId ? [{ gatewayChargeId: evento.gatewayChargeId }] : []),
          ...(evento.gatewayOrderId ? [{ gatewayId: evento.gatewayOrderId }] : []),
          ...(evento.referencia ? [{ id: evento.referencia }] : []),
        ],
      },
    });
    if (!pagamento) {
      await this.d.prisma.eventoGateway.update({ where: { id: evento.eventId }, data: { erro: 'Pagamento não encontrado' } });
      this.d.log.warn({ evento: evento.tipo, charge: evento.gatewayChargeId }, 'Webhook de pagamento sem correspondência');
      return 'IGNORADO';
    }
    const tenantId = pagamento.tenantId;
    let acao = 'SEM_ACAO';
    if (evento.status === 'PAGO') {
      await this.confirmar(tenantId, pagamento.id, { valorPagoCentavos: evento.valorPagoCentavos, pagoEm: evento.pagoEm, origem: 'GATEWAY' });
      acao = 'CONFIRMADO';
    } else if (evento.status === 'ESTORNADO' && pagamento.status === 'PAGO') {
      await this.d.prisma.$transaction(async (tx) => {
        await tx.pagamento.update({ where: { id: pagamento.id }, data: { status: 'ESTORNADO', estornadoEm: new Date() } });
        if (pagamento.locacaoId) await recalcularStatusPagamentoLocacao(forTenant(tx as PrismaClient, tenantId), tenantId, pagamento.locacaoId);
        await tx.auditLog.create({ data: { tenantId, acao: 'PAGAMENTO_ESTORNADO_GATEWAY', entidade: 'Pagamento', entidadeId: pagamento.id, depois: { evento: evento.tipo } } });
      });
      acao = 'ESTORNADO';
    } else if (evento.status === 'FALHOU') {
      const clienteId = pagamento.locacaoId ? (await this.d.prisma.locacao.findUnique({ where: { id: pagamento.locacaoId } }))?.clienteId : null;
      if (clienteId) {
        await this.d.notifier.notificar({ tenantId, userId: clienteId, tipo: 'PAGAMENTO_FALHOU', titulo: 'Pagamento não aprovado', corpo: 'Seu pagamento não foi aprovado. Tente outro método no app.', dados: { pagamentoId: pagamento.id } });
      }
      acao = 'FALHA_NOTIFICADA';
    }
    await this.d.prisma.eventoGateway.update({ where: { id: evento.eventId }, data: { processado: true, tenantId } });
    return acao;
  }

  /** Conciliação: consulta no gateway pagamentos pendentes com cobrança gerada. */
  async conciliar(tenantId: string, limite = 50) {
    const pendentes = await this.db(tenantId).pagamento.findMany({ where: { tenantId, status: { in: ['PENDENTE', 'ATRASADO'] }, gatewayChargeId: { not: null } }, take: limite });
    let confirmados = 0;
    for (const p of pendentes) {
      const r = await (await this.gw(tenantId)).consultarCobranca(p.gatewayChargeId!).catch(() => null);
      if (r?.status === 'PAGO') {
        await this.confirmar(tenantId, p.id, { valorPagoCentavos: r.valorPagoCentavos, pagoEm: r.pagoEm, origem: 'GATEWAY' });
        confirmados++;
      }
    }
    return { verificados: pendentes.length, confirmados };
  }

  assertDono(p: { locacao?: { clienteId: string } | null }, userId: string) {
    if (p.locacao && p.locacao.clienteId !== userId) throw new ForbiddenError();
  }
}
