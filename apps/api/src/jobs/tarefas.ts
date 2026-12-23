import type { PrismaClient } from '@prisma/client';
import { duracaoCurta, etapaCobranca, formatarBRL, horaBrasilia, lerConfiguracoesTenant, MOTIVO_BLOQUEIO_VENCIMENTO, rastreadorOnline } from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import { forTenant } from '@/lib/prisma';
import type { EventBus } from '@/lib/events';
import type { NotificationService } from '@/integrations/notification';
import type { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { recalcularStatusPagamentoLocacao } from '@/modules/pagamentos/service';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { avisarEquipe } from '@/modules/alertas/equipe';

export interface TarefasDeps {
  prisma: PrismaClient;
  notifier: NotificationService;
  bloqueio: BloqueioService;
  events: EventBus;
  log: FastifyBaseLogger;
  /** Maquininha (Cielo Smart): consulta cobranças esperando, refaz baixas e expira pedidos parados. */
  maquininha?: { sincronizarPendentes(agora?: Date): Promise<unknown> };
  /** Cartão no app (Link de Pagamento Cielo): confere cobranças esperando e dá baixa nas aprovadas. */
  cartaoOnline?: { sincronizarPendentes(agora?: Date): Promise<unknown> };
}

/**
 * Tarefas periódicas. Cada método é idempotente e pode rodar em qualquer
 * frequência — o BullMQ (src/jobs/scheduler.ts) só dispara. Nos testes, chame direto.
 */
export class TarefasAgendadas {
  constructor(private readonly d: TarefasDeps) {}

  private async tenants() {
    return this.d.prisma.tenant.findMany({ where: { ativo: true }, select: { id: true, configuracoes: true } });
  }

  /**
   * Régua de cobrança: lembretes antes do vencimento, marca ATRASADO no vencimento
   * e, passada a tolerância, solicita BLOQUEIO AUTOMÁTICO (respeitando a trava de velocidade).
   */
  async reguaCobranca(agora = new Date()) {
    const resumo = { lembretes: 0, atrasados: 0, bloqueiosSolicitados: 0, bloqueiosAgendados: 0 };
    for (const t of await this.tenants()) {
      const cfg = lerConfiguracoesTenant(t.configuracoes);
      const regua = { lembretesDiasAntes: cfg.lembretesDiasAntes, toleranciaHoras: cfg.toleranciaHoras, bloqueioAutomatico: cfg.bloqueioAutomatico };
      const db = forTenant(this.d.prisma, t.id);
      const abertos = await db.pagamento.findMany({
        where: { tenantId: t.id, status: { in: ['PENDENTE', 'ATRASADO'] }, locacaoId: { not: null }, vencimento: { lte: new Date(agora.getTime() + 11 * 86_400_000) } },
        include: { locacao: { select: { id: true, clienteId: true, motoId: true, status: true } } },
      });
      for (const p of abertos) {
        const loc = p.locacao;
        if (!loc) continue;
        const etapa = etapaCobranca(p.vencimento, agora, regua);
        if (etapa.etapa === 'LEMBRETE') {
          const n = await this.d.notifier.notificar({
            tenantId: t.id,
            userId: loc.clienteId,
            tipo: 'VENCIMENTO',
            titulo: etapa.diasAntes === 0 ? 'Sua fatura vence hoje' : `Sua fatura vence em ${etapa.diasAntes} dia(s)`,
            corpo: `Fatura de ${formatarBRL(p.valorCentavos)}. Pague pelo app com PIX ou cartão (ou na loja) e evite o bloqueio da moto.`,
            dados: { pagamentoId: p.id },
            canais: ['PUSH', 'WHATSAPP'],
            chaveDedupe: `lembrete-${etapa.diasAntes}:${p.id}`,
          });
          if (n) resumo.lembretes++;
          continue;
        }
        if (etapa.etapa === 'NADA') continue;

        if (p.status === 'PENDENTE') {
          await db.$transaction(async (tx) => {
            await tx.pagamento.update({ where: { id: p.id, tenantId: t.id }, data: { status: 'ATRASADO' } });
            await recalcularStatusPagamentoLocacao(tx, t.id, loc.id, agora);
          });
          resumo.atrasados++;
          await this.d.notifier.notificar({
            tenantId: t.id,
            userId: loc.clienteId,
            tipo: 'ATRASO',
            titulo: 'Pagamento em atraso',
            corpo: `Sua fatura de ${formatarBRL(p.valorCentavos)} venceu. Regularize em até ${cfg.toleranciaHoras} h para evitar o bloqueio da moto.`,
            dados: { pagamentoId: p.id },
            canais: ['PUSH', 'WHATSAPP', 'EMAIL'],
            chaveDedupe: `atraso:${p.id}`,
          });
        }

        if (etapa.etapa === 'BLOQUEAR' && (loc.status === 'ATIVA' || loc.status === 'VENCIDA')) {
          const moto = await db.moto.findFirst({ where: { id: loc.motoId, tenantId: t.id } });
          if (!moto || moto.bloqueada) continue;
          const pendente = await db.comandoRastreador.count({ where: { motoId: moto.id, tenantId: t.id, status: 'AGENDADO', tipo: 'BLOQUEIO' } });
          if (pendente) continue; // o reprocessamento cuida
          const r = await this.d.bloqueio.executar({
            tenantId: t.id,
            motoId: moto.id,
            bloquear: true,
            motivo: `Inadimplência: fatura ${p.id} vencida há ${Math.floor(etapa.horasAtraso)} h`,
            origem: 'SISTEMA',
            usuarioId: null,
          });
          resumo.bloqueiosSolicitados++;
          if (r.resultado === 'AGENDADO') resumo.bloqueiosAgendados++;
          const existe = await db.alerta.findFirst({ where: { tenantId: t.id, motoId: moto.id, tipo: 'INADIMPLENCIA', resolvido: false } });
          if (!existe) {
            const alerta = await db.alerta.create({
              data: { tenantId: t.id, motoId: moto.id, tipo: 'INADIMPLENCIA', severidade: 'ATENCAO', mensagem: `Inadimplência: ${formatarBRL(p.valorCentavos)} vencido (moto ${moto.chassi}). Bloqueio ${r.resultado.toLowerCase()}.`, dados: { pagamentoId: p.id } },
            });
            this.d.events.emit('alerta.criado', { tenantId: t.id, alertaId: alerta.id, tipo: alerta.tipo, motoId: moto.id, mensagem: alerta.mensagem, severidade: alerta.severidade });
          }
        }
      }
    }
    return resumo;
  }

  /**
   * ATIVA com dataFim passada → VENCIDA; com renovação já valendo (paga e assinada) → ENCERRADA.
   * Origem VENCIDA cuja renovação passou a valer depois também é encerrada.
   */
  async atualizarVencimentos(agora = new Date()) {
    const candidatas = await this.d.prisma.locacao.findMany({
      where: { deletedAt: null, OR: [{ status: 'ATIVA', dataFim: { lt: agora } }, { status: 'VENCIDA' }] },
      include: { renovacoes: { where: { status: 'ATIVA' }, select: { id: true } }, moto: { select: { pontoRetirada: { select: { nome: true, endereco: true } } } } },
    });
    let venceu = 0;
    let encerradasPorRenovacao = 0;
    for (const l of candidatas) {
      if (l.renovacoes.length) {
        await this.d.prisma.locacao.update({ where: { id: l.id }, data: { status: 'ENCERRADA' } });
        encerradasPorRenovacao++;
        continue;
      }
      if (l.status === 'VENCIDA') continue;
      await this.d.prisma.locacao.update({ where: { id: l.id }, data: { status: 'VENCIDA' } });
      venceu++;
      const cfg = lerConfiguracoesTenant((await this.d.prisma.tenant.findUnique({ where: { id: l.tenantId }, select: { configuracoes: true } }))?.configuracoes);
      const ponto = l.moto.pontoRetirada;
      await this.d.notifier.notificar({
        tenantId: l.tenantId,
        userId: l.clienteId,
        tipo: 'LOCACAO_VENCIDA',
        titulo: 'Sua locação venceu',
        corpo: cfg.bloqueioAoVencer
          ? `Renove e pague pelo app${ponto ? ` ou devolva a moto em ${ponto.nome}` : ''}. Sem renovação paga, a moto é bloqueada assim que estiver parada.`
          : `Renove e pague pelo app${ponto ? ` ou devolva a moto em ${ponto.nome}` : ''}.`,
        dados: { locacaoId: l.id },
        canais: ['PUSH', 'WHATSAPP'],
        chaveDedupe: `vencida:${l.id}`,
      });
    }
    return { venceu, encerradasPorRenovacao };
  }

  /**
   * Segurança das locações (a cada minuto):
   * 1. aviso ao cliente X minutos antes do fim (padrão 20);
   * 2. vencimento (ATIVA → VENCIDA);
   * 3. bloqueio automático da moto vencida sem renovação paga — pelo BloqueioService,
   *    que nunca bloqueia em movimento (agenda e tenta de novo quando parar);
   * 4. desbloqueio quando a locação volta a valer (renovação paga) ou a moto foi devolvida.
   */
  async segurancaLocacoes(agora = new Date()) {
    const resumo = { avisos: 0, venceu: 0, bloqueiosSolicitados: 0, bloqueiosAgendados: 0, desbloqueios: 0 };
    for (const t of await this.tenants()) {
      const cfg = lerConfiguracoesTenant(t.configuracoes);
      const db = forTenant(this.d.prisma, t.id);

      // 1. Aviso antes do fim
      const terminando = await db.locacao.findMany({
        where: { tenantId: t.id, deletedAt: null, status: 'ATIVA', dataFim: { gt: agora, lte: new Date(agora.getTime() + cfg.avisoTerminoMinutos * 60_000) } },
        include: { renovacoes: { where: { status: { in: ['ATIVA', 'PENDENTE_ASSINATURA', 'PENDENTE_PAGAMENTO'] } }, select: { status: true } }, moto: { select: { pontoRetirada: { select: { nome: true } } } } },
      });
      for (const l of terminando) {
        if (l.renovacoes.some((r) => r.status === 'ATIVA')) continue; // já renovou e pagou
        const ponto = l.moto.pontoRetirada;
        const pendente = l.renovacoes.length > 0;
        const n = await this.d.notifier.notificar({
          tenantId: t.id,
          userId: l.clienteId,
          tipo: 'LOCACAO_TERMINANDO',
          titulo: `Sua locação termina às ${horaBrasilia(l.dataFim)}`,
          corpo: `${pendente ? 'Sua renovação só vale com o pagamento confirmado: pague pelo app' : 'Renove pelo app'}${ponto ? ` ou devolva a moto em ${ponto.nome}` : ''}. Faltam ${duracaoCurta(l.dataFim.getTime() - agora.getTime())}.${cfg.bloqueioAoVencer ? ' Depois do horário, a moto é bloqueada assim que estiver parada.' : ''}`,
          dados: { locacaoId: l.id },
          canais: ['PUSH', 'WHATSAPP'],
          chaveDedupe: `termino:${l.id}:${l.dataFim.getTime()}`,
        });
        if (n) resumo.avisos++;
      }
    }

    // 2. Vencimento
    resumo.venceu = (await this.atualizarVencimentos(agora)).venceu;

    for (const t of await this.tenants()) {
      const cfg = lerConfiguracoesTenant(t.configuracoes);
      const db = forTenant(this.d.prisma, t.id);

      // 3. Bloqueio das vencidas
      if (cfg.bloqueioAoVencer) {
        const vencidas = await db.locacao.findMany({
          where: { tenantId: t.id, deletedAt: null, status: 'VENCIDA', dataFim: { lte: new Date(agora.getTime() - cfg.toleranciaVencimentoMinutos * 60_000) } },
          include: { moto: { select: { id: true, chassi: true, bloqueada: true, imeiRastreador: true } }, cliente: { select: { nome: true } } },
        });
        for (const l of vencidas) {
          const moto = l.moto;
          if (moto.bloqueada || !moto.imeiRastreador) continue;
          const recente = await db.comandoRastreador.count({
            where: { tenantId: t.id, motoId: moto.id, tipo: 'BLOQUEIO', OR: [{ status: 'AGENDADO' }, { status: 'FALHOU', motivo: { startsWith: MOTIVO_BLOQUEIO_VENCIMENTO }, criadoEm: { gte: new Date(agora.getTime() - 10 * 60_000) } }] },
          });
          if (recente) continue; // agendado (moto andando) é reprocessado; falha recente espera 10 min
          const r = await this.d.bloqueio.executar({
            tenantId: t.id,
            motoId: moto.id,
            bloquear: true,
            motivo: `${MOTIVO_BLOQUEIO_VENCIMENTO} em ${l.dataFim.toISOString()} sem renovação paga (locação ${l.id})`,
            origem: 'SISTEMA',
            usuarioId: null,
          });
          resumo.bloqueiosSolicitados++;
          if (r.resultado === 'AGENDADO') resumo.bloqueiosAgendados++;
          const existe = await db.alerta.findFirst({ where: { tenantId: t.id, motoId: moto.id, tipo: 'LOCACAO_VENCIDA', resolvido: false } });
          if (!existe) {
            const a = await db.alerta.create({
              data: {
                tenantId: t.id,
                motoId: moto.id,
                tipo: 'LOCACAO_VENCIDA',
                severidade: 'ATENCAO',
                mensagem: `Locação de ${l.cliente.nome} venceu às ${horaBrasilia(l.dataFim)} sem renovação paga (moto ${moto.chassi}). Bloqueio ${r.resultado === 'ENVIADO' ? 'enviado' : r.resultado === 'AGENDADO' ? 'agendado: moto em movimento' : r.resultado.toLowerCase()}.`,
                dados: { locacaoId: l.id },
              },
            });
            this.d.events.emit('alerta.criado', { tenantId: t.id, alertaId: a.id, tipo: a.tipo, motoId: moto.id, mensagem: a.mensagem, severidade: a.severidade });
          }
        }
      }

      // 4. Desbloqueio: renovação passou a valer ou a moto foi devolvida
      const comVencimento = await db.comandoRastreador.findMany({
        where: { tenantId: t.id, tipo: 'BLOQUEIO', origem: 'SISTEMA', motivo: { startsWith: MOTIVO_BLOQUEIO_VENCIMENTO }, status: { in: ['ENVIADO', 'AGENDADO'] }, criadoEm: { gte: new Date(agora.getTime() - 60 * 86_400_000) } },
        orderBy: { criadoEm: 'desc' },
        distinct: ['motoId'],
        select: { motoId: true },
      });
      for (const { motoId } of comVencimento) {
        const aindaVencida = await db.locacao.count({ where: { tenantId: t.id, motoId, deletedAt: null, status: 'VENCIDA' } });
        if (aindaVencida) continue;
        await db.comandoRastreador.updateMany({ where: { tenantId: t.id, motoId, status: 'AGENDADO', tipo: 'BLOQUEIO', motivo: { startsWith: MOTIVO_BLOQUEIO_VENCIMENTO } }, data: { status: 'FALHOU', respostaProvedor: { cancelado: 'Locação renovada ou moto devolvida antes do envio' } } });
        await db.alerta.updateMany({ where: { tenantId: t.id, motoId, tipo: { in: ['LOCACAO_VENCIDA', 'BLOQUEIO_PENDENTE'] }, resolvido: false }, data: { resolvido: true, resolvidoEm: agora } });
        const moto = await db.moto.findFirst({ where: { id: motoId, tenantId: t.id }, select: { bloqueada: true } });
        if (!moto?.bloqueada) continue;
        const ultimo = await db.comandoRastreador.findFirst({ where: { tenantId: t.id, motoId, tipo: 'BLOQUEIO', status: 'ENVIADO' }, orderBy: { criadoEm: 'desc' } });
        // Só desfaz o bloqueio por vencimento; bloqueio manual ou por outro motivo continua.
        if (ultimo?.origem !== 'SISTEMA' || !ultimo.motivo.startsWith(MOTIVO_BLOQUEIO_VENCIMENTO)) continue;
        const r = await this.d.bloqueio.executar({ tenantId: t.id, motoId, bloquear: false, motivo: 'Locação renovada ou moto devolvida — desbloqueio automático', origem: 'SISTEMA', usuarioId: null });
        if (r.resultado === 'ENVIADO') resumo.desbloqueios++;
      }
    }
    return resumo;
  }

  /** Reenvia bloqueios AGENDADOS (moto estava em movimento) — expira após 72 h. */
  async reprocessarBloqueiosAgendados(agora = new Date()) {
    const agendados = await this.d.prisma.comandoRastreador.findMany({
      where: { status: 'AGENDADO', tipo: 'BLOQUEIO', criadoEm: { gte: new Date(agora.getTime() - 72 * 3_600_000) } },
      orderBy: { criadoEm: 'desc' },
      distinct: ['motoId'],
    });
    const resultado = { tentados: 0, enviados: 0, aindaEmMovimento: 0 };
    for (const c of agendados) {
      resultado.tentados++;
      // Marca o comando atual como processado; o BloqueioService registra o novo (ENVIADO ou outro AGENDADO).
      await this.d.prisma.comandoRastreador.updateMany({ where: { motoId: c.motoId, status: 'AGENDADO', tipo: 'BLOQUEIO' }, data: { status: 'FALHOU' } });
      const r = await this.d.bloqueio.executar({ tenantId: c.tenantId, motoId: c.motoId, bloquear: true, motivo: c.motivo, origem: c.origem, usuarioId: c.usuarioId });
      if (r.resultado === 'ENVIADO') {
        resultado.enviados++;
        await this.d.prisma.alerta.updateMany({ where: { motoId: c.motoId, tipo: 'BLOQUEIO_PENDENTE', resolvido: false }, data: { resolvido: true, resolvidoEm: agora } });
      }
      if (r.resultado === 'AGENDADO') resultado.aindaEmMovimento++;
    }
    await this.d.prisma.comandoRastreador.updateMany({ where: { status: 'AGENDADO', criadoEm: { lt: new Date(agora.getTime() - 72 * 3_600_000) } }, data: { status: 'FALHOU' } });
    return resultado;
  }

  /** Reservas vencidas → EXPIRADA e moto volta a DISPONIVEL. Pagamento confirmado vira crédito/estorno manual (auditado). */
  async expirarReservas(agora = new Date()) {
    const expiradas = await this.d.prisma.reserva.findMany({ where: { status: { in: ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'] }, expiraEm: { lt: agora } }, include: { pagamentos: true } });
    for (const r of expiradas) {
      const db = forTenant(this.d.prisma, r.tenantId);
      await db.$transaction(async (tx) => {
        await tx.reserva.update({ where: { id: r.id, tenantId: r.tenantId }, data: { status: 'EXPIRADA' } });
        await tx.moto.updateMany({ where: { id: r.motoId, tenantId: r.tenantId, status: 'RESERVADA' }, data: { status: 'DISPONIVEL' } });
        await tx.pagamento.updateMany({ where: { reservaId: r.id, tenantId: r.tenantId, status: { in: ['PENDENTE', 'ATRASADO'] } }, data: { status: 'CANCELADO' } });
        const pago = r.pagamentos.find((p) => p.status === 'PAGO');
        await registrarAuditoria(tx, { tenantId: r.tenantId, usuarioId: null }, {
          acao: 'RESERVA_EXPIRADA',
          entidade: 'Reserva',
          entidadeId: r.id,
          depois: { politica: pago ? 'CREDITO_OU_ESTORNO_PENDENTE' : 'SEM_PAGAMENTO', pagamentoId: pago?.id },
        });
      });
      const corpo = r.peloApp
        ? 'O prazo para retirar a moto acabou e a reserva caiu. Se você pagou, vamos devolver o valor ou deixar como crédito.'
        : 'Sua reserva expirou. Se você pagou, o valor vira crédito ou será estornado.';
      await this.d.notifier.notificar({ tenantId: r.tenantId, userId: r.clienteId, tipo: 'RESERVA_EXPIRADA', titulo: 'Reserva expirada', corpo, chaveDedupe: `reserva-exp:${r.id}` });
      const pago = r.pagamentos.find((p) => p.status === 'PAGO');
      const dbAviso = forTenant(this.d.prisma, r.tenantId);
      const cliente = await dbAviso.user.findFirst({ where: { id: r.clienteId, tenantId: r.tenantId }, select: { nome: true } });
      const deps = { events: this.d.events, notifier: this.d.notifier };
      if (pago) {
        const valor = formatarBRL(pago.valorPagoCentavos ?? pago.valorCentavos);
        await avisarEquipe(dbAviso, deps, {
          tenantId: r.tenantId,
          tipo: 'LOCACAO_APP',
          severidade: 'CRITICO',
          motoId: r.motoId,
          mensagem: `Reserva paga de ${cliente?.nome ?? 'cliente'} expirou sem retirada: devolver ${valor} ou deixar como crédito (Financeiro).`,
          dados: { reservaId: r.id, pagamentoId: pago.id, clienteId: r.clienteId },
          link: '/painel/financeiro',
          perfis: ['FINANCEIRO', 'ADMIN'],
          titulo: 'Reserva paga expirou',
          chaveDedupe: `reserva-exp-fin:${r.id}`,
        });
      } else {
        await avisarEquipe(dbAviso, deps, {
          tenantId: r.tenantId,
          tipo: 'RESERVA_NOVA',
          severidade: 'INFO',
          motoId: r.motoId,
          mensagem: `Reserva de ${cliente?.nome ?? 'cliente'} expirou sem pagamento. A moto voltou para a frota.`,
          dados: { reservaId: r.id, clienteId: r.clienteId },
          link: '/painel/reservas',
          titulo: 'Reserva expirada',
        });
      }
    }
    // Lembrete para quem reservou pelo app: faltam 10 minutos para retirar.
    const quaseVencendo = await this.d.prisma.reserva.findMany({
      where: { peloApp: true, status: { in: ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'] }, expiraEm: { gt: agora, lte: new Date(agora.getTime() + 10 * 60_000) } },
      select: { id: true, tenantId: true, clienteId: true, status: true, motoId: true, cliente: { select: { nome: true } } },
    });
    for (const r of quaseVencendo) {
      const jaAvisado = await this.d.prisma.alerta.count({ where: { tenantId: r.tenantId, tipo: 'LOCACAO_APP', dados: { path: ['prazoReservaId'], equals: r.id } } });
      if (!jaAvisado) {
        await avisarEquipe(forTenant(this.d.prisma, r.tenantId), { events: this.d.events, notifier: this.d.notifier }, {
          tenantId: r.tenantId,
          tipo: 'LOCACAO_APP',
          severidade: 'ATENCAO',
          motoId: r.motoId,
          mensagem: `Faltam 10 minutos para ${r.cliente.nome} retirar a moto reservada pelo app${r.status === 'AGUARDANDO_PAGAMENTO' ? ' (ainda sem pagamento)' : ''}.`,
          dados: { prazoReservaId: r.id, clienteId: r.clienteId },
          link: '/painel/reservas',
          titulo: 'Reserva perto de vencer',
        });
      }
      await this.d.notifier.notificar({
        tenantId: r.tenantId,
        userId: r.clienteId,
        tipo: 'RESERVA_PRAZO',
        titulo: 'Faltam 10 minutos ⏱️',
        corpo: r.status === 'AGUARDANDO_PAGAMENTO' ? 'Pague e retire a moto em até 10 minutos, senão a reserva cai.' : 'Retire a moto em até 10 minutos, senão a reserva cai.',
        chaveDedupe: `reserva-10min:${r.id}`,
      });
    }
    return { expiradas: expiradas.length, avisadas: quaseVencendo.length };
  }

  /** Rastreadores sem comunicação → alerta RASTREADOR_OFFLINE. */
  async verificarRastreadoresOffline(agora = new Date()) {
    let alertas = 0;
    for (const t of await this.tenants()) {
      const cfg = lerConfiguracoesTenant(t.configuracoes);
      const db = forTenant(this.d.prisma, t.id);
      const motos = await db.moto.findMany({ where: { tenantId: t.id, deletedAt: null, imeiRastreador: { not: null }, status: { notIn: ['INATIVA'] } }, select: { id: true, chassi: true, ultimaComunicacaoEm: true } });
      for (const m of motos) {
        if (rastreadorOnline(m.ultimaComunicacaoEm, Math.min(cfg.rastreadorOnlineHoras, 6), agora)) continue;
        const existe = await db.alerta.findFirst({ where: { tenantId: t.id, motoId: m.id, tipo: 'RASTREADOR_OFFLINE', resolvido: false } });
        if (existe) continue;
        const a = await db.alerta.create({ data: { tenantId: t.id, motoId: m.id, tipo: 'RASTREADOR_OFFLINE', severidade: 'ATENCAO', mensagem: `Rastreador da moto ${m.chassi} sem comunicação desde ${m.ultimaComunicacaoEm?.toISOString() ?? 'nunca'}` } });
        this.d.events.emit('alerta.criado', { tenantId: t.id, alertaId: a.id, tipo: a.tipo, motoId: m.id, mensagem: a.mensagem, severidade: a.severidade });
        alertas++;
      }
    }
    return { alertas };
  }

  /** Chamados com SLA estourado → notifica a equipe de atendimento. */
  async sincronizarMaquininhas(agora = new Date()) {
    if (!this.d.maquininha) return { ignorado: true };
    return this.d.maquininha.sincronizarPendentes(agora);
  }

  async sincronizarCartoesOnline(agora = new Date()) {
    if (!this.d.cartaoOnline) return { ignorado: true };
    return this.d.cartaoOnline.sincronizarPendentes(agora);
  }

  async verificarSlaChamados(agora = new Date()) {
    const atrasados = await this.d.prisma.chamadoSuporte.findMany({ where: { status: { in: ['ABERTO', 'EM_ATENDIMENTO'] }, slaAte: { lt: agora } }, select: { id: true, tenantId: true, categoria: true } });
    for (const c of atrasados) {
      await this.d.notifier.notificarEquipe(c.tenantId, ['ATENDIMENTO', 'ADMIN'], { tipo: 'SLA_ESTOURADO', titulo: 'Chamado com SLA estourado', corpo: `Chamado ${c.categoria} (${c.id}) passou do prazo.`, chaveDedupe: `sla:${c.id}` });
    }
    return { atrasados: atrasados.length };
  }
}
