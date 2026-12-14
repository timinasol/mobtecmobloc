import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { idParamSchema, pontoCreateSchema, pontoUpdateSchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { NotFoundError } from '@/lib/errors';
import { z } from 'zod';
import { registrarAuditoria } from '@/modules/audit/audit.service';

export const pontoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Pontos / Pátios'];
  const gerir = app.requirePermission('pontos.gerenciar');

  app.get('/', { preHandler: app.requirePermission('pontos.ver'), schema: { tags, summary: 'Pontos de retirada/devolução com estoque por status', security } }, async (req) => {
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

  app.post('/:id/vincular-motos', {
    preHandler: gerir,
    schema: {
      tags, summary: 'Usar este ponto como local de retirada e devolução das motos sem ponto (ou de todas)', security, params: idParamSchema,
      body: z.object({ todas: z.boolean().default(false) }), response: { 200: z.object({ motos: z.number() }) },
    },
  }, async (req) => {
    const ctx = requestContext(req);
    const ponto = await ctx.db.pontoRetirada.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, ativo: true } });
    if (!ponto) throw new NotFoundError('Ponto');
    const motos = await ctx.db.$transaction(async (tx) => {
      const r = await tx.moto.updateMany({ where: { tenantId: ctx.tenantId, deletedAt: null, ...(req.body.todas ? {} : { pontoRetiradaId: null }) }, data: { pontoRetiradaId: ponto.id } });
      await registrarAuditoria(tx, ctx.audit, { acao: 'PONTO_VINCULADO_MOTOS', entidade: 'PontoRetirada', entidadeId: ponto.id, depois: { motos: r.count, todas: req.body.todas } });
      return r.count;
    });
    return { motos };
  });
};
