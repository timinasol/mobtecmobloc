import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { alertaListQuerySchema, idParamSchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { NotFoundError } from '@/lib/errors';

export const alertaRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Alertas'];
  const interno = app.requirePermission('alertas.ver');

  app.get('/', { preHandler: interno, schema: { tags, summary: 'Central de alertas (cerca, bateria, offline, violação, inadimplência...)', security, querystring: alertaListQuerySchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const q = req.query;
    const where = { tenantId, ...(q.tipo ? { tipo: q.tipo } : {}), ...(q.motoId ? { motoId: q.motoId } : {}), ...(q.resolvido !== undefined ? { resolvido: q.resolvido } : {}) };
    const [data, total, porTipo] = await Promise.all([
      db.alerta.findMany({ where, include: { moto: { select: { nome: true, cor: true, chassi: true, modelo: true, ultimaLat: true, ultimaLng: true } } }, orderBy: [{ resolvido: 'asc' }, { criadoEm: 'desc' }], ...toSkipTake(q) }),
      db.alerta.count({ where }),
      db.alerta.groupBy({ by: ['tipo'], where: { tenantId, resolvido: false }, _count: true }),
    ]);
    return { data, meta: buildMeta(q, total), abertosPorTipo: Object.fromEntries(porTipo.map((t) => [t.tipo, t._count])) };
  });

  app.post('/:id/resolver', { preHandler: app.requirePermission('alertas.resolver'), schema: { tags, summary: 'Marcar alerta como resolvido', security, params: idParamSchema, body: z.object({ observacao: z.string().max(500).optional() }) } }, async (req) => {
    const { db, tenantId, userId } = requestContext(req);
    const r = await db.alerta.updateMany({ where: { id: req.params.id, tenantId, resolvido: false }, data: { resolvido: true, resolvidoPorId: userId, resolvidoEm: new Date() } });
    if (!r.count) throw new NotFoundError('Alerta aberto');
    return { ok: true };
  });

  app.post('/vistos', {
    preHandler: app.requirePermission('alertas.resolver'),
    schema: {
      tags,
      summary: 'Marcar avisos como vistos: os ids informados, todos os em aberto (todos: true) ou, sem nada, só os informativos (INFO)',
      security,
      body: z.object({ ids: z.array(z.string()).max(200).optional(), todos: z.boolean().optional() }),
      response: { 200: z.object({ vistos: z.number().int() }) },
    },
  }, async (req) => {
    const { db, tenantId, userId } = requestContext(req);
    const ids = req.body.ids;
    const r = await db.alerta.updateMany({
      where: { tenantId, resolvido: false, ...(ids?.length ? { id: { in: ids } } : req.body.todos ? {} : { severidade: 'INFO' }) },
      data: { resolvido: true, resolvidoPorId: userId, resolvidoEm: new Date() },
    });
    return { vistos: r.count };
  });
};
