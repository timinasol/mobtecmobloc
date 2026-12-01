import type { PrismaClient } from '@prisma/client';
import { etapaCobranca, formatarBRL, lerConfiguracoesTenant, rastreadorOnline } from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import { forTenant } from '@/lib/prisma';
import type { EventBus } from '@/lib/events';
import type { NotificationService } from '@/integrations/notification';
import type { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { recalcularStatusPagamentoLocacao } from '@/modules/pagamentos/service';
import { registrarAuditoria } from '@/modules/audit/audit.service';

export interface TarefasDeps {
  prisma: PrismaClient;
  notifier: NotificationService;
  bloqueio: BloqueioService;
  events: EventBus;
  log: FastifyBaseLogger;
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
            corpo: `Fatura de ${formatarBRL(p.valorCentavos)}. Pague pelo app com PIX, cartão ou boleto e evite o bloqueio da moto.`,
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

  /** ATIVA com dataFim passada → VENCIDA; origem de renovação ativa já iniciada → ENCERRADA. */
  async atualizarVencimentos(agora = new Date()) {
    const vencidas = await this.d.prisma.locacao.findMany({ where: { status: 'ATIVA', dataFim: { lt: agora }, deletedAt: null }, include: { renovacoes: { where: { status: 'ATIVA' } } } });
    let venceu = 0;
    let encerradasPorRenovacao = 0;
    for (const l of vencidas) {
      if (l.renovacoes.length) {
        await this.d.prisma.locacao.update({ where: { id: l.id }, data: { status: 'ENCERRADA' } });
        encerradasPorRenovacao++;
        continue;
      }
      await this.d.prisma.locacao.update({ where: { id: l.id }, data: { status: 'VENCIDA' } });
      venceu++;
      await this.d.notifier.notificar({
        tenantId: l.tenantId,
        userId: l.clienteId,
        tipo: 'LOCACAO_VENCIDA',
        titulo: 'Sua locação venceu',
        corpo: 'Renove pelo app para continuar usando a moto.',
        dados: { locacaoId: l.id },
        chaveDedupe: `vencida:${l.id}`,
      });
    }
    return { venceu, encerradasPorRenovacao };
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
      await this.d.notifier.notificar({ tenantId: r.tenantId, userId: r.clienteId, tipo: 'RESERVA_EXPIRADA', titulo: 'Reserva expirada', corpo: 'Sua reserva expirou. Se você pagou, o valor vira crédito ou será estornado.', chaveDedupe: `reserva-exp:${r.id}` });
      if (r.pagamentos.some((p) => p.status === 'PAGO')) {
        await this.d.notifier.notificarEquipe(r.tenantId, ['FINANCEIRO', 'ADMIN'], { tipo: 'RESERVA_EXPIRADA_PAGA', titulo: 'Reserva paga expirou', corpo: `Reserva ${r.id} expirou com pagamento confirmado: decidir crédito ou estorno.`, chaveDedupe: `reserva-exp-fin:${r.id}` });
      }
    }
    return { expiradas: expiradas.length };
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
  async verificarSlaChamados(agora = new Date()) {
    const atrasados = await this.d.prisma.chamadoSuporte.findMany({ where: { status: { in: ['ABERTO', 'EM_ATENDIMENTO'] }, slaAte: { lt: agora } }, select: { id: true, tenantId: true, categoria: true } });
    for (const c of atrasados) {
      await this.d.notifier.notificarEquipe(c.tenantId, ['ATENDIMENTO', 'ADMIN'], { tipo: 'SLA_ESTOURADO', titulo: 'Chamado com SLA estourado', corpo: `Chamado ${c.categoria} (${c.id}) passou do prazo.`, chaveDedupe: `sla:${c.id}` });
    }
    return { atrasados: atrasados.length };
  }
}
