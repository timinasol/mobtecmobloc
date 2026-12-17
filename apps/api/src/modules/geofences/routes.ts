import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { geofenceCreateSchema, geofenceUpdateSchema, idParamSchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { NotFoundError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { GeofenceRepository } from './repository';

const select = { id: true, nome: true, tipo: true, acao: true, geojson: true, ativo: true, createdAt: true, updatedAt: true } as const;

export const geofenceRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Cercas virtuais'];
  const repo = new GeofenceRepository(app.prisma);
  const gerir = app.requirePermission('geofences.gerenciar');

  app.get('/', { preHandler: app.requirePermission('geofences.ver'), schema: { tags, summary: 'Listar cercas (GeoJSON para o mapa)', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.geofence.findMany({ where: { tenantId }, select, orderBy: { nome: 'asc' } });
  });

  app.post('/', { preHandler: gerir, schema: { tags, summary: 'Criar cerca (polígono desenhado no mapa)', security, body: geofenceCreateSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    const id = await repo.criar(ctx.tenantId, req.body);
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'GEOFENCE_CRIADA', entidade: 'Geofence', entidadeId: id, depois: { nome: req.body.nome, tipo: req.body.tipo, acao: req.body.acao } });
    return reply.status(201).send(await ctx.db.geofence.findFirstOrThrow({ where: { id, tenantId: ctx.tenantId }, select }));
  });

  app.patch('/:id', { preHandler: gerir, schema: { tags, summary: 'Atualizar cerca', security, params: idParamSchema, body: geofenceUpdateSchema } }, async (req) => {
    const ctx = requestContext(req);
    const atual = await ctx.db.geofence.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId }, select });
    if (!atual) throw new NotFoundError('Cerca');
    const { geojson, ...dados } = req.body;
    if (geojson) await repo.atualizarArea(ctx.tenantId, atual.id, geojson);
    if (Object.keys(dados).length) await ctx.db.geofence.update({ where: { id: atual.id, tenantId: ctx.tenantId }, data: dados });
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'GEOFENCE_ATUALIZADA', entidade: 'Geofence', entidadeId: atual.id, antes: atual, depois: req.body });
    return ctx.db.geofence.findFirstOrThrow({ where: { id: atual.id, tenantId: ctx.tenantId }, select });
  });

  app.delete('/:id', { preHandler: gerir, schema: { tags, summary: 'Remover cerca', security, params: idParamSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    const r = await ctx.db.geofence.deleteMany({ where: { id: req.params.id, tenantId: ctx.tenantId } });
    if (!r.count) throw new NotFoundError('Cerca');
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'GEOFENCE_REMOVIDA', entidade: 'Geofence', entidadeId: req.params.id });
    return reply.status(204).send();
  });

  app.get('/eventos', { preHandler: app.requirePermission('geofences.ver'), schema: { tags, summary: 'Eventos de entrada/saída', security, querystring: z.object({ motoId: z.string().optional(), geofenceId: z.string().optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.eventoGeofence.findMany({ where: { tenantId, ...req.query }, include: { geofence: { select: { nome: true, tipo: true } }, moto: { select: { nome: true, cor: true, chassi: true } } }, orderBy: { ocorridoEm: 'desc' }, take: 300 });
  });
};
