import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { booleanoQuery, diasDoPlanoPorHoras, idParamSchema, planoCreateSchema, planoUpdateSchema, Role, ROLES_INTERNOS } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { NotFoundError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';

const planoSchema = z.object({
  id: z.string(),
  nome: z.string(),
  tipo: z.string(),
  duracaoDias: z.number().int(),
  duracaoHoras: z.number().int().nullable(),
  valorCentavos: z.number().int(),
  caucaoCentavos: z.number().int(),
  franquiaKm: z.number().int().nullable(),
  ativo: z.boolean(),
  visivelCliente: z.boolean(),
});

/** Plano por horas: `duracaoDias` acompanha as horas (arredondado para cima) para relatórios e ordenação. */
function normalizarDuracao<T extends { duracaoDias?: number; duracaoHoras?: number | null }>(b: T): T {
  return b.duracaoHoras ? { ...b, duracaoDias: diasDoPlanoPorHoras(b.duracaoHoras) } : b;
}

export const planoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Planos'];
  const ler = app.requireRole(...ROLES_INTERNOS, Role.CLIENTE);
  const gerir = app.requirePermission('planos.gerenciar');

  app.get('/', { preHandler: ler, schema: { tags, summary: 'Listar planos (cliente vê só os ativos e visíveis na Área do cliente)', security, querystring: z.object({ incluirInativos: booleanoQuery.default(false) }), response: { 200: z.array(planoSchema), ...erros } } }, async (req) => {
    const { db, tenantId, role } = requestContext(req);
    const cliente = role === 'CLIENTE';
    const soAtivos = cliente || !req.query.incluirInativos;
    return db.plano.findMany({ where: { tenantId, deletedAt: null, ...(soAtivos ? { ativo: true } : {}), ...(cliente ? { visivelCliente: true } : {}) }, orderBy: [{ duracaoDias: 'asc' }, { duracaoHoras: { sort: 'asc', nulls: 'last' } }] });
  });

  app.post('/', { preHandler: gerir, schema: { tags, summary: 'Criar plano', security, body: planoCreateSchema, response: { 201: planoSchema, ...erros } } }, async (req, reply) => {
    const ctx = requestContext(req);
    const plano = await ctx.db.$transaction(async (tx) => {
      const p = await tx.plano.create({ data: { ...normalizarDuracao(req.body), tenantId: ctx.tenantId } });
      await registrarAuditoria(tx, ctx.audit, { acao: 'PLANO_CRIADO', entidade: 'Plano', entidadeId: p.id, depois: p });
      return p;
    });
    return reply.status(201).send(plano);
  });

  app.patch('/:id', { preHandler: gerir, schema: { tags, summary: 'Atualizar plano (alteração de valores é auditada)', security, params: idParamSchema, body: planoUpdateSchema, response: { 200: planoSchema, ...erros } } }, async (req) => {
    const ctx = requestContext(req);
    const antes = await ctx.db.plano.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, deletedAt: null } });
    if (!antes) throw new NotFoundError('Plano');
    return ctx.db.$transaction(async (tx) => {
      const p = await tx.plano.update({ where: { id: antes.id, tenantId: ctx.tenantId }, data: normalizarDuracao(req.body) });
      await registrarAuditoria(tx, ctx.audit, { acao: 'PLANO_ATUALIZADO', entidade: 'Plano', entidadeId: p.id, antes, depois: p });
      return p;
    });
  });

  app.delete('/:id', { preHandler: gerir, schema: { tags, summary: 'Arquivar plano (soft delete)', security, params: idParamSchema, response: { 204: z.null(), ...erros } } }, async (req, reply) => {
    const ctx = requestContext(req);
    const r = await ctx.db.plano.updateMany({ where: { id: req.params.id, tenantId: ctx.tenantId, deletedAt: null }, data: { deletedAt: new Date(), ativo: false } });
    if (!r.count) throw new NotFoundError('Plano');
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'PLANO_ARQUIVADO', entidade: 'Plano', entidadeId: req.params.id });
    return reply.status(204).send(null);
  });
};
