import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyReply } from 'fastify';
import { periodoQuerySchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';

type Linha = Record<string, string | number | null>;

function responder(reply: FastifyReply, formato: 'json' | 'csv', nome: string, linhas: Linha[]) {
  if (formato === 'json') return reply.send(linhas);
  const cols = Object.keys(linhas[0] ?? { vazio: '' });
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(';'), ...linhas.map((l) => cols.map((c) => esc(l[c])).join(';'))].join('\n');
  return reply.type('text/csv; charset=utf-8').header('Content-Disposition', `attachment; filename="${nome}.csv"`).send('﻿' + csv);
}

const periodo = (q: { de?: Date; ate?: Date }) => ({ de: q.de ?? new Date(Date.now() - 30 * 86_400_000), ate: q.ate ?? new Date() });
const reais = (c: number | null | undefined) => ((c ?? 0) / 100).toFixed(2);

/** Relatórios gerenciais (JSON ou CSV, compatível com Excel). */
export const relatorioRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Relatórios'];
  const pre = app.requirePermission('relatorios.ver');

  app.get('/receita', { preHandler: pre, schema: { tags, summary: 'Receita por modelo e plano', security, querystring: periodoQuerySchema } }, async (req, reply) => {
    const { db, tenantId } = requestContext(req);
    const { de, ate } = periodo(req.query);
    const pags = await db.pagamento.findMany({ where: { tenantId, status: 'PAGO', pagoEm: { gte: de, lte: ate } }, select: { valorPagoCentavos: true, valorCentavos: true, tipo: true, locacao: { select: { moto: { select: { modelo: true } }, plano: { select: { nome: true } } } } } });
    const mapa = new Map<string, Linha>();
    for (const p of pags) {
      const k = `${p.locacao?.moto.modelo ?? '-'}|${p.locacao?.plano.nome ?? '-'}`;
      const l = mapa.get(k) ?? { modelo: p.locacao?.moto.modelo ?? '-', plano: p.locacao?.plano.nome ?? '-', pagamentos: 0, receita: 0 };
      l.pagamentos = Number(l.pagamentos) + 1;
      l.receita = Number(l.receita) + (p.valorPagoCentavos ?? p.valorCentavos);
      mapa.set(k, l);
    }
    return responder(reply, req.query.formato, 'receita', [...mapa.values()].map((l) => ({ ...l, receita: reais(Number(l.receita)) })));
  });

  app.get('/inadimplencia', { preHandler: pre, schema: { tags, summary: 'Faturas vencidas por cliente', security, querystring: periodoQuerySchema } }, async (req, reply) => {
    const { db, tenantId } = requestContext(req);
    const vencidos = await db.pagamento.findMany({ where: { tenantId, status: { in: ['ATRASADO', 'PENDENTE'] }, vencimento: { lt: new Date() } }, include: { locacao: { select: { cliente: { select: { nome: true, cpf: true, telefone: true } }, moto: { select: { chassi: true, bloqueada: true } } } } }, orderBy: { vencimento: 'asc' } });
    return responder(reply, req.query.formato, 'inadimplencia', vencidos.map((p) => ({ cliente: p.locacao?.cliente.nome ?? '-', cpf: p.locacao?.cliente.cpf ?? '', telefone: p.locacao?.cliente.telefone ?? '', chassi: p.locacao?.moto.chassi ?? '', motoBloqueada: p.locacao?.moto.bloqueada ? 'sim' : 'não', valor: reais(p.valorCentavos), vencimento: p.vencimento.toISOString().slice(0, 10), diasAtraso: Math.floor((Date.now() - p.vencimento.getTime()) / 86_400_000) })));
  });

  app.get('/ocupacao', { preHandler: pre, schema: { tags, summary: 'Ocupação e tempo médio de locação por modelo', security, querystring: periodoQuerySchema } }, async (req, reply) => {
    const { db, tenantId } = requestContext(req);
    const { de, ate } = periodo(req.query);
    const [motos, locacoes] = await Promise.all([
      db.moto.groupBy({ by: ['modelo'], where: { tenantId, deletedAt: null }, _count: true }),
      db.locacao.findMany({ where: { tenantId, deletedAt: null, status: { in: ['ATIVA', 'VENCIDA', 'ENCERRADA'] }, dataInicio: { lte: ate }, dataFim: { gte: de } }, select: { dataInicio: true, dataFim: true, moto: { select: { modelo: true } } } }),
    ]);
    const diasPeriodo = Math.max(1, (ate.getTime() - de.getTime()) / 86_400_000);
    return responder(reply, req.query.formato, 'ocupacao', motos.map((m) => {
      const locs = locacoes.filter((l) => l.moto.modelo === m.modelo);
      const diasLocados = locs.reduce((s, l) => s + (Math.min(l.dataFim.getTime(), ate.getTime()) - Math.max(l.dataInicio.getTime(), de.getTime())) / 86_400_000, 0);
      const media = locs.length ? locs.reduce((s, l) => s + (l.dataFim.getTime() - l.dataInicio.getTime()) / 86_400_000, 0) / locs.length : 0;
      return { modelo: m.modelo, motos: m._count, locacoes: locs.length, ocupacaoPercentual: Math.round((diasLocados / (m._count * diasPeriodo)) * 1000) / 10, tempoMedioDias: Math.round(media * 10) / 10 };
    }));
  });

  app.get('/manutencao', { preHandler: pre, schema: { tags, summary: 'Custo de manutenção por moto', security, querystring: periodoQuerySchema } }, async (req, reply) => {
    const { db, tenantId } = requestContext(req);
    const { de, ate } = periodo(req.query);
    const custos = await db.manutencao.groupBy({ by: ['motoId'], where: { tenantId, abertaEm: { gte: de, lte: ate } }, _sum: { custoCentavos: true }, _count: true });
    const motos = await db.moto.findMany({ where: { tenantId, id: { in: custos.map((c) => c.motoId) } }, select: { id: true, chassi: true, modelo: true, hodometroKm: true } });
    const m = new Map(motos.map((x) => [x.id, x]));
    return responder(reply, req.query.formato, 'manutencao', custos.map((c) => ({ chassi: m.get(c.motoId)?.chassi ?? '', modelo: m.get(c.motoId)?.modelo ?? '', ordens: c._count, custo: reais(c._sum.custoCentavos), hodometroKm: m.get(c.motoId)?.hodometroKm ?? null })));
  });

  app.get('/km-rodado', { preHandler: pre, schema: { tags, summary: 'Km rodado por moto (vistorias entrega × devolução)', security, querystring: periodoQuerySchema } }, async (req, reply) => {
    const { db, tenantId } = requestContext(req);
    const { de, ate } = periodo(req.query);
    const devolucoes = await db.vistoria.findMany({ where: { tenantId, deletedAt: null, tipo: 'DEVOLUCAO', realizadaEm: { gte: de, lte: ate } }, select: { hodometroKm: true, locacaoId: true, moto: { select: { chassi: true, modelo: true } }, locacao: { select: { vistorias: { where: { tipo: 'ENTREGA', deletedAt: null }, select: { hodometroKm: true } } } } } });
    return responder(reply, req.query.formato, 'km-rodado', devolucoes.map((v) => ({ chassi: v.moto.chassi, modelo: v.moto.modelo, locacao: v.locacaoId, km: v.hodometroKm !== null && v.locacao.vistorias[0]?.hodometroKm != null ? Math.round((v.hodometroKm - v.locacao.vistorias[0].hodometroKm) * 10) / 10 : null })));
  });
};
