import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { ROLES_INTERNOS } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';

/** KPIs do painel. */
export const dashboardRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/kpis', { preHandler: app.requireRole(...ROLES_INTERNOS), schema: { tags: ['Dashboard'], summary: 'KPIs: frota, ocupação, receita, inadimplência, vencimentos, alertas', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const agora = new Date();
    const inicioMes = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1));
    const em3dias = new Date(agora.getTime() + 3 * 86_400_000);
    const [frota, receitaMes, vencidos, aReceber, vencendo, bloqueadas, chamados, alertas, reservas] = await Promise.all([
      db.moto.groupBy({ by: ['status'], where: { tenantId, deletedAt: null }, _count: true }),
      db.pagamento.aggregate({ where: { tenantId, status: 'PAGO', pagoEm: { gte: inicioMes } }, _sum: { valorPagoCentavos: true, valorCentavos: true } }),
      db.pagamento.aggregate({ where: { tenantId, status: { in: ['ATRASADO', 'PENDENTE'] }, vencimento: { lt: agora } }, _sum: { valorCentavos: true }, _count: true }),
      db.pagamento.aggregate({ where: { tenantId, status: { in: ['PENDENTE', 'ATRASADO'] } }, _sum: { valorCentavos: true } }),
      db.locacao.findMany({ where: { tenantId, status: 'ATIVA', dataFim: { gte: agora, lte: em3dias } }, select: { id: true, dataFim: true, cliente: { select: { nome: true } }, moto: { select: { chassi: true } } }, orderBy: { dataFim: 'asc' } }),
      db.moto.count({ where: { tenantId, bloqueada: true, deletedAt: null } }),
      db.chamadoSuporte.count({ where: { tenantId, status: { in: ['ABERTO', 'EM_ATENDIMENTO'] } } }),
      db.alerta.groupBy({ by: ['tipo'], where: { tenantId, resolvido: false }, _count: true }),
      db.reserva.count({ where: { tenantId, status: { in: ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'] } } }),
    ]);
    const porStatus = Object.fromEntries(frota.map((f) => [f.status, f._count]));
    const total = frota.reduce((s, f) => s + f._count, 0);
    const operacional = total - (porStatus.INATIVA ?? 0) - (porStatus.SINISTRADA ?? 0);
    const ocupadas = (porStatus.LOCADA ?? 0) + (porStatus.BLOQUEADA ?? 0) + (porStatus.RESERVADA ?? 0);
    const receita = receitaMes._sum.valorPagoCentavos ?? receitaMes._sum.valorCentavos ?? 0;
    const inadimplente = vencidos._sum.valorCentavos ?? 0;
    return {
      frota: { total, porStatus },
      ocupacaoPercentual: operacional ? Math.round((ocupadas / operacional) * 1000) / 10 : 0,
      receitaMesCentavos: receita,
      inadimplencia: { valorCentavos: inadimplente, faturas: vencidos._count, percentual: aReceber._sum.valorCentavos ? Math.round((inadimplente / (aReceber._sum.valorCentavos + receita || 1)) * 1000) / 10 : 0 },
      aReceberCentavos: aReceber._sum.valorCentavos ?? 0,
      locacoesVencendo3Dias: vencendo,
      motosBloqueadas: bloqueadas,
      chamadosAbertos: chamados,
      reservasAtivas: reservas,
      alertasAbertos: Object.fromEntries(alertas.map((a) => [a.tipo, a._count])),
    };
  });
};
