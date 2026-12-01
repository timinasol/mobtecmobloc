import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { idParamSchema, pontoCreateSchema, pontoUpdateSchema, Role, ROLES_INTERNOS } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { NotFoundError } from '@/lib/errors';

export const pontoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Pontos / Pátios'];
  const gerir = app.requireRole(Role.ADMIN, Role.OPERACAO);

  app.get('/', { preHandler: app.requireRole(...ROLES_INTERNOS), schema: { tags, summary: 'Pontos de retirada/devolução com estoque por status', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const [pontos, estoque] = await Promise.all([
      db.pontoRetirada.findMany({ where: { tenantId }, orderBy: { nome: 'asc' } }),
      db.moto.groupBy({ by: ['pontoRetiradaId', 'status'], where: { tenantId, deletedAt: null, pontoRetiradaId: { not: null } }, _count: true }),
    ]);
    return pontos.map((p) => ({ ...p, lat: Number(p.lat), lng: Number(p.lng), estoque: Object.fromEntries(estoque.filter((e) => e.pontoRetiradaId === p.id).map((e) => [e.status, e._count])) }));
  });

  app.post('/', { preHandler: gerir, schema: { tags, summary: 'Criar ponto', security, body: pontoCreateSchema } }, async (req, reply) => {
    const { db, tenantId } = requestContext(req);
    return reply.status(201).send(await db.pontoRetirada.create({ data: { ...req.body, tenantId } }));
  });

  app.patch('/:id', { preHandler: gerir, schema: { tags, summary: 'Atualizar ponto', security, params: idParamSchema, body: pontoUpdateSchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const r = await db.pontoRetirada.updateMany({ where: { id: req.params.id, tenantId }, data: req.body });
    if (!r.count) throw new NotFoundError('Ponto');
    return db.pontoRetirada.findFirstOrThrow({ where: { id: req.params.id, tenantId } });
  });
};
