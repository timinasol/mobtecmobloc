import type { CobrancaMaquininha, PrismaClient } from '@prisma/client';
import { codigoPagamentoCielo, formatarBRL, lerPedidoCielo, parteDaMaquininha, rotuloFormaMaquininha, type CobrarMaquininhaInput } from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import { BusinessRuleError, ConflictError, ExternalServiceError, NotFoundError } from '@/lib/errors';
import { forTenant } from '@/lib/prisma';
import { CieloError } from '@/integrations/maquininha/cielo.client';
import type { MaquininhaDaEmpresa } from '@/modules/integracoes/runtime';
import { registrarAuditoria, type AuditContext } from '@/modules/audit/audit.service';
import type { PagamentoService } from '@/modules/pagamentos/service';

export interface MaquininhaDeps {
  prisma: PrismaClient;
  maquininha: (tenantId: string) => Promise<MaquininhaDaEmpresa | null>;
  pagamentos: PagamentoService;
  log: FastifyBaseLogger;
}

/** Pedido parado na maquininha por mais que isso sai dela e a cobrança expira. */
export const EXPIRA_COBRANCA_MAQUININHA_MIN = 60;
/** Consultas seguidas à Cielo para a mesma cobrança (o painel consulta a cada poucos segundos). */
const INTERVALO_MINIMO_CONSULTA_MS = 2_500;

const ABERTOS = ['PENDENTE', 'ATRASADO'] as const;
const DESCRICAO_TIPO: Record<string, string> = { LOCACAO: 'Locação', RENOVACAO: 'Renovação', CAUCAO: 'Caução', MULTA: 'Multa', AVARIA: 'Avaria', RESERVA: 'Reserva', OUTRO: 'Cobrança' };

export const semResposta = <T extends CobrancaMaquininha>(c: T) => {
  const { resposta: _r, ...resto } = c;
  void _r;
  return resto;
};

/**
 * Cobrança no balcão pela maquininha Cielo Smart (integração remota).
 * Fluxo: cria o pedido na Cielo → aparece no app "Pedidos" da maquininha → cliente paga →
 * webhook da Cielo, consulta do painel ou a rotina de 1 min lê o pedido → cobrança PAGA → se as
 * cobranças pagas fecham o valor devido, a baixa do pagamento sai sozinha (com bandeira, parcelas e NSU).
 * O webhook só serve de gatilho: o resultado vem sempre da consulta autenticada do pedido na Cielo.
 */
export class MaquininhaService {
  constructor(private readonly d: MaquininhaDeps) {}

  private db(tenantId: string) {
    return forTenant(this.d.prisma, tenantId);
  }

  private async config(tenantId: string): Promise<MaquininhaDaEmpresa> {
    const m = await this.d.maquininha(tenantId);
    if (!m) throw new BusinessRuleError('A maquininha Cielo não está configurada. Peça ao administrador: Configurações → Integrações → Maquininha Cielo Smart.', 'MAQUININHA_NAO_CONFIGURADA');
    return m;
  }

  async configuracao(tenantId: string) {
    const m = await this.d.maquininha(tenantId);
    return { ativa: !!m, sandbox: m?.sandbox ?? false, terminais: m?.terminais ?? [] };
  }

  private async carregar(tenantId: string, id: string) {
    const c = await this.db(tenantId).cobrancaMaquininha.findFirst({ where: { id, tenantId } });
    if (!c) throw new NotFoundError('Cobrança da maquininha');
    return c;
  }

  async cobrar(tenantId: string, input: CobrarMaquininhaInput, audit: AuditContext) {
    const m = await this.config(tenantId);
    const db = this.db(tenantId);
    const p = await db.pagamento.findFirst({
      where: { id: input.pagamentoId, tenantId },
      include: { locacao: { select: { cliente: { select: { nome: true } } } }, reserva: { select: { cliente: { select: { nome: true } } } } },
    });
    if (!p) throw new NotFoundError('Pagamento');
    if (!(ABERTOS as readonly string[]).includes(p.status)) throw new ConflictError(`Este pagamento está ${p.status.toLowerCase()}`, 'PAGAMENTO_NAO_RECEBIVEL');

    const terminal = input.terminal?.trim() || null;
    if (terminal && m.terminais.length && !m.terminais.some((t) => t.numero === terminal)) {
      throw new BusinessRuleError('Essa maquininha não está cadastrada na integração', 'MAQUININHA_DESCONHECIDA');
    }
    const outras = await db.cobrancaMaquininha.findMany({ where: { pagamentoId: p.id, tenantId, status: { in: ['AGUARDANDO', 'PAGA'] } } });
    if (outras.some((c) => c.status === 'AGUARDANDO')) {
      throw new ConflictError('Já existe uma cobrança esperando na maquininha para este pagamento. Aguarde o cliente pagar ou cancele antes de mandar outra.', 'MAQUININHA_EM_ANDAMENTO');
    }
    const jaPago = outras.reduce((s, c) => s + (c.valorPagoCentavos ?? c.valorCentavos), 0);
    if (jaPago + input.valorCentavos > p.valorCentavos) {
      throw new BusinessRuleError(`O valor passa do que falta receber na maquininha (${formatarBRL(Math.max(p.valorCentavos - jaPago, 0))}).`, 'MAQUININHA_VALOR_EXCEDE');
    }

    const forma = input.forma ?? null;
    const parcelas = forma === 'CREDITO' ? input.parcelas : 1;
    const c = await db.cobrancaMaquininha.create({
      data: { tenantId, pagamentoId: p.id, terminal, forma, parcelas, valorCentavos: input.valorCentavos, criadoPorId: audit.usuarioId },
    });

    const cliente = (p.locacao ?? p.reserva)?.cliente.nome ?? '';
    const descricao = (p.descricao || DESCRICAO_TIPO[p.tipo] || 'Cobrança').slice(0, 60);
    try {
      const pedidoId = await m.client.criarPedido({
        numero: c.id,
        referencia: [cliente.split(' ')[0], descricao].filter(Boolean).join(' · ').slice(0, 60) || 'Mobloc',
        descricaoItem: descricao,
        valorCentavos: input.valorCentavos,
        ...codigoPagamentoCielo(forma, parcelas, m.parcelamento),
        terminal,
      });
      const enviada = await db.cobrancaMaquininha.update({ where: { id: c.id, tenantId }, data: { pedidoId, sincronizadoEm: new Date() } });
      await registrarAuditoria(db, audit, {
        acao: 'MAQUININHA_COBRANCA_ENVIADA',
        entidade: 'Pagamento',
        entidadeId: p.id,
        depois: { cobrancaId: c.id, pedidoId, valor: input.valorCentavos, forma: rotuloFormaMaquininha(forma, parcelas), terminal: terminal ?? 'todas' },
      });
      return enviada;
    } catch (err) {
      const mensagem = err instanceof CieloError ? err.message : 'Falha ao enviar para a maquininha';
      await db.cobrancaMaquininha.update({ where: { id: c.id, tenantId }, data: { status: 'ERRO', erro: mensagem.slice(0, 300) } });
      this.d.log.warn({ err, cobrancaId: c.id }, 'Cielo recusou o pedido');
      if (err instanceof CieloError && (err.status === 401 || err.status === 403)) {
        throw new ExternalServiceError('A Cielo recusou as credenciais da integração. Peça ao administrador para conferir em Integrações.', 'MAQUININHA_CREDENCIAIS');
      }
      throw new ExternalServiceError(`Não foi possível mandar para a maquininha: ${mensagem}`, 'MAQUININHA_FALHOU');
    }
  }

  /** Cobranças do pagamento (as que estão esperando são consultadas na Cielo antes de responder). */
  async listar(tenantId: string, pagamentoId: string) {
    const lista = await this.db(tenantId).cobrancaMaquininha.findMany({ where: { pagamentoId, tenantId }, orderBy: { createdAt: 'asc' } });
    const atualizadas = await Promise.all(lista.map((c) => (c.status === 'AGUARDANDO' ? this.sincronizar(tenantId, c.id).catch(() => c) : c)));
    return atualizadas.map(semResposta);
  }

  /**
   * Lê o pedido na Cielo. Pago (valor confirmado ≥ cobrado) → PAGA e tenta a baixa automática.
   * Pedido sumido na Cielo (404) → CANCELADA. Falha de rede não muda nada (tenta de novo depois).
   */
  async sincronizar(tenantId: string, id: string, opts: { forcar?: boolean } = {}): Promise<CobrancaMaquininha> {
    const db = this.db(tenantId);
    const c = await this.carregar(tenantId, id);
    if (c.status === 'PAGA' && !c.baixadaEm) await this.tentarBaixaAutomatica(tenantId, c.pagamentoId);
    if (c.status !== 'AGUARDANDO' || !c.pedidoId) return c;
    if (!opts.forcar && c.sincronizadoEm && Date.now() - c.sincronizadoEm.getTime() < INTERVALO_MINIMO_CONSULTA_MS) return c;

    const m = await this.d.maquininha(tenantId);
    if (!m) return c;
    let pedido: unknown;
    try {
      pedido = await m.client.consultarPedido(c.pedidoId);
    } catch (err) {
      if (err instanceof CieloError && err.status === 404) {
        await db.cobrancaMaquininha.updateMany({ where: { id: c.id, tenantId, status: 'AGUARDANDO' }, data: { status: 'CANCELADA', erro: 'Pedido excluído na Cielo', sincronizadoEm: new Date() } });
        return this.carregar(tenantId, id);
      }
      this.d.log.warn({ err, cobrancaId: c.id }, 'Falha ao consultar pedido na Cielo');
      await db.cobrancaMaquininha.update({ where: { id: c.id, tenantId }, data: { sincronizadoEm: new Date(), erro: (err as Error).message.slice(0, 300) } });
      return this.carregar(tenantId, id);
    }

    const r = lerPedidoCielo(pedido);
    const resposta = JSON.parse(JSON.stringify(pedido ?? null)) as object;
    if (r.valorPagoCentavos >= c.valorCentavos) {
      // updateMany condicional: webhook, painel e rotina podem chegar juntos; só um marca como paga.
      const marcou = await db.cobrancaMaquininha.updateMany({
        where: { id: c.id, tenantId, status: 'AGUARDANDO' },
        data: {
          status: 'PAGA',
          formaPaga: r.forma ?? c.forma,
          parcelasPagas: r.parcelas,
          valorPagoCentavos: c.valorCentavos,
          bandeira: r.bandeira,
          cartaoFinal: r.cartaoFinal,
          autorizacao: r.autorizacao,
          nsu: r.nsu,
          terminalPago: r.terminal,
          pagaEm: new Date(),
          erro: null,
          resposta,
          sincronizadoEm: new Date(),
        },
      });
      if (marcou.count) {
        await registrarAuditoria(db, { tenantId, usuarioId: null }, {
          acao: 'MAQUININHA_PAGA',
          entidade: 'Pagamento',
          entidadeId: c.pagamentoId,
          depois: { cobrancaId: c.id, valor: c.valorCentavos, forma: rotuloFormaMaquininha(r.forma ?? c.forma, r.parcelas), bandeira: r.bandeira, nsu: r.nsu, autorizacao: r.autorizacao, terminal: r.terminal },
        });
        await this.tentarBaixaAutomatica(tenantId, c.pagamentoId);
      }
    } else {
      await db.cobrancaMaquininha.update({ where: { id: c.id, tenantId }, data: { sincronizadoEm: new Date(), erro: null, resposta } });
    }
    return this.carregar(tenantId, id);
  }

  /**
   * Se as cobranças pagas na maquininha (ainda não usadas) fecham exatamente o valor do pagamento em aberto,
   * dá a baixa com as formas lidas da Cielo. Pagamento dividido com dinheiro fica para a equipe confirmar no Receber.
   */
  async tentarBaixaAutomatica(tenantId: string, pagamentoId: string): Promise<boolean> {
    const db = this.db(tenantId);
    const p = await db.pagamento.findFirst({ where: { id: pagamentoId, tenantId } });
    if (!p) return false;
    if (!(ABERTOS as readonly string[]).includes(p.status)) {
      // Pagamento já fechado (ex.: dividido com dinheiro e confirmado no Receber): as pagas na maquininha já entraram nele.
      await db.cobrancaMaquininha.updateMany({ where: { pagamentoId, tenantId, status: 'PAGA', baixadaEm: null }, data: { baixadaEm: new Date() } });
      return false;
    }
    const pagas = await db.cobrancaMaquininha.findMany({ where: { pagamentoId, tenantId, status: 'PAGA', baixadaEm: null }, orderBy: { createdAt: 'asc' } });
    const total = pagas.reduce((s, c) => s + (c.valorPagoCentavos ?? c.valorCentavos), 0);
    if (!pagas.length || total !== p.valorCentavos) return false;

    const ids = pagas.map((c) => c.id);
    const trava = await db.cobrancaMaquininha.updateMany({ where: { id: { in: ids }, tenantId, baixadaEm: null }, data: { baixadaEm: new Date() } });
    if (trava.count !== ids.length) return false;
    try {
      await this.d.pagamentos.baixaManual(
        tenantId,
        pagamentoId,
        { partes: pagas.map(parteDaMaquininha), observacao: pagas.length > 1 ? 'Recebido na maquininha Cielo (várias transações)' : 'Recebido na maquininha Cielo' },
        pagas[0]!.criadoPorId,
      );
      return true;
    } catch (err) {
      if (err instanceof ConflictError && err.code === 'PAGAMENTO_JA_PAGO') return false;
      await db.cobrancaMaquininha.updateMany({ where: { id: { in: ids }, tenantId }, data: { baixadaEm: null } });
      this.d.log.error({ err, pagamentoId }, 'Baixa automática da maquininha falhou');
      return false;
    }
  }

  /** Tira o pedido da maquininha. Se o cliente já pagou, não cancela (o estorno é na própria maquininha). */
  async cancelar(tenantId: string, id: string, audit: AuditContext) {
    const db = this.db(tenantId);
    const c = await this.sincronizar(tenantId, id, { forcar: true });
    if (c.status === 'PAGA') throw new ConflictError('O cliente já pagou na maquininha. Para devolver, faça o cancelamento da venda na própria maquininha.', 'MAQUININHA_JA_PAGA');
    if (c.status !== 'AGUARDANDO') return c;
    const m = await this.d.maquininha(tenantId);
    if (m && c.pedidoId) {
      try {
        await m.client.excluirPedido(c.pedidoId);
      } catch (err) {
        if (!(err instanceof CieloError && err.status === 404)) {
          throw new ExternalServiceError(`A Cielo não tirou o pedido da maquininha: ${(err as Error).message}. Tente de novo ou exclua no app Pedidos.`, 'MAQUININHA_FALHOU');
        }
      }
    }
    await db.cobrancaMaquininha.updateMany({ where: { id: c.id, tenantId, status: 'AGUARDANDO' }, data: { status: 'CANCELADA' } });
    await registrarAuditoria(db, audit, { acao: 'MAQUININHA_COBRANCA_CANCELADA', entidade: 'Pagamento', entidadeId: c.pagamentoId, depois: { cobrancaId: c.id, valor: c.valorCentavos } });
    return this.carregar(tenantId, id);
  }

  /** Sandbox: simula o cliente pagando na maquininha (POST /orders/{id}/transactions) e lê o resultado. */
  async simular(tenantId: string, id: string) {
    const m = await this.config(tenantId);
    if (!m.sandbox) throw new BusinessRuleError('Simular pagamento só existe com a integração em sandbox', 'MAQUININHA_SO_SANDBOX');
    const c = await this.carregar(tenantId, id);
    if (c.status !== 'AGUARDANDO' || !c.pedidoId) throw new ConflictError('Esta cobrança não está esperando pagamento', 'MAQUININHA_NAO_AGUARDANDO');
    try {
      await m.client.simularPagamento(c.pedidoId, { valorCentavos: c.valorCentavos, produto: c.forma ?? 'CREDITO', parcelas: c.parcelas });
    } catch (err) {
      throw new ExternalServiceError(`A Cielo recusou a simulação: ${(err as Error).message}`, 'MAQUININHA_FALHOU');
    }
    return this.sincronizar(tenantId, id, { forcar: true });
  }

  /** Notificação da Cielo (mudança de status ou transação): só dispara a consulta do pedido. */
  async processarWebhook(corpo: unknown): Promise<'PROCESSADO' | 'IGNORADO'> {
    const b = (corpo ?? {}) as Record<string, unknown>;
    const ids = [b.order_id, b.orderId, b.id].filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length < 100);
    if (!ids.length) return 'IGNORADO';
    const c = await this.d.prisma.cobrancaMaquininha.findFirst({ where: { pedidoId: { in: ids } }, select: { id: true, tenantId: true, status: true } });
    if (!c || (c.status !== 'AGUARDANDO' && c.status !== 'PAGA')) return 'IGNORADO';
    await this.sincronizar(c.tenantId, c.id, { forcar: true });
    return 'PROCESSADO';
  }

  /**
   * Rotina (1 min): consulta as cobranças esperando, refaz baixas automáticas que falharam e
   * tira da maquininha os pedidos parados há mais de EXPIRA_COBRANCA_MAQUININHA_MIN.
   */
  async sincronizarPendentes(agora = new Date()) {
    const pendentes = await this.d.prisma.cobrancaMaquininha.findMany({
      where: { OR: [{ status: 'AGUARDANDO' }, { status: 'PAGA', baixadaEm: null }] },
      select: { id: true, tenantId: true, status: true, pagamentoId: true, pedidoId: true, createdAt: true },
      take: 200,
      orderBy: { createdAt: 'asc' },
    });
    let pagas = 0;
    let expiradas = 0;
    for (const p of pendentes) {
      try {
        const c = await this.sincronizar(p.tenantId, p.id, { forcar: true });
        if (c.status === 'PAGA' && p.status === 'AGUARDANDO') pagas++;
        if (c.status === 'AGUARDANDO' && agora.getTime() - c.createdAt.getTime() > EXPIRA_COBRANCA_MAQUININHA_MIN * 60_000) {
          const m = await this.d.maquininha(c.tenantId);
          if (m && c.pedidoId) await m.client.excluirPedido(c.pedidoId).catch((err: unknown) => {
            if (!(err instanceof CieloError && err.status === 404)) throw err;
          });
          const r = await this.db(c.tenantId).cobrancaMaquininha.updateMany({ where: { id: c.id, tenantId: c.tenantId, status: 'AGUARDANDO' }, data: { status: 'EXPIRADA' } });
          expiradas += r.count;
        }
      } catch (err) {
        this.d.log.warn({ err, cobrancaId: p.id }, 'Sincronização da maquininha falhou');
      }
    }
    return { verificadas: pendentes.length, pagas, expiradas };
  }
}
