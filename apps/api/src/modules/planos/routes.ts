import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { booleanoQuery, caucaoPlanosSchema, diasDoPlanoPorHoras, idParamSchema, planoCreateSchema, planoUpdateSchema, Role, ROLES_INTERNOS } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { NotFoundError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { conveniosDoCliente, filtroPlanosDoCliente } from '@/modules/convenios/service';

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
  convenioId: z.string().nullable(),
  convenio: z.object({ id: z.string(), nome: z.string() }).nullable().optional(),
});

/** Plano por horas: `duracaoDias` acompanha as horas (arredondado para cima) para relatórios e ordenação. */
function normalizarDuracao<T extends { duracaoDias?: number; duracaoHoras?: number | null }>(b: T): T {
  return b.duracaoHoras ? { ...b, duracaoDias: diasDoPlanoPorHoras(b.duracaoHoras) } : b;
}

/** O convênio escolhido precisa ser desta empresa. */
async function conferirConvenio(db: ReturnType<typeof requestContext>['db'], tenantId: string, convenioId: string | null | undefined) {
  if (!convenioId) return;
  const c = await db.convenio.findFirst({ where: { id: convenioId, tenantId, deletedAt: null }, select: { id: true } });
  if (!c) throw new NotFoundError('Convênio');
}

export const planoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Planos'];
  const ler = app.requireRole(...ROLES_INTERNOS, Role.CLIENTE);
  const gerir = app.requirePermission('planos.gerenciar');

  app.get('/', { preHandler: ler, schema: { tags, summary: 'Listar planos (cliente vê só os ativos e visíveis na Área do cliente)', security, querystring: z.object({ incluirInativos: booleanoQuery.default(false) }), response: { 200: z.array(planoSchema), ...erros } } }, async (req) => {
    const { db, tenantId, role, userId } = requestContext(req);
    const ordem = [{ duracaoDias: 'asc' as const }, { duracaoHoras: { sort: 'asc' as const, nulls: 'last' as const } }];
    const convenio = { select: { id: true, nome: true } };
    if (role === 'CLIENTE') {
      // Cliente: só os visíveis; os de convênio (ex.: hóspedes do hotel) só com acesso liberado e válido.
      const convenios = await conveniosDoCliente(db, tenantId, userId);
      return db.plano.findMany({ where: { tenantId, deletedAt: null, ...filtroPlanosDoCliente(convenios) }, include: { convenio }, orderBy: ordem });
    }
    return db.plano.findMany({ where: { tenantId, deletedAt: null, ...(req.query.incluirInativos ? {} : { ativo: true }) }, include: { convenio }, orderBy: ordem });
  });

  app.post('/', { preHandler: gerir, schema: { tags, summary: 'Criar plano', security, body: planoCreateSchema, response: { 201: planoSchema, ...erros } } }, async (req, reply) => {
    const ctx = requestContext(req);
    await conferirConvenio(ctx.db, ctx.tenantId, req.body.convenioId);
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
    await conferirConvenio(ctx.db, ctx.tenantId, req.body.convenioId);
    return ctx.db.$transaction(async (tx) => {
      const p = await tx.plano.update({ where: { id: antes.id, tenantId: ctx.tenantId }, data: normalizarDuracao(req.body) });
      await registrarAuditoria(tx, ctx.audit, { acao: 'PLANO_ATUALIZADO', entidade: 'Plano', entidadeId: p.id, antes, depois: p });
      return p;
    });
  });

  app.put('/caucao', { preHandler: gerir, schema: { tags, summary: 'Caução padrão: grava o valor e aplica aos planos marcados (os demais ficam sem caução)', security, body: caucaoPlanosSchema } }, async (req) => {
    const ctx = requestContext(req);
    const { valorCentavos, planoIds } = req.body;
    return ctx.db.$transaction(async (tx) => {
      const planos = await tx.plano.findMany({ where: { tenantId: ctx.tenantId, deletedAt: null }, select: { id: true, nome: true, caucaoCentavos: true } });
      const marcados = new Set(planoIds);
      const desconhecido = planoIds.find((id) => !planos.some((p) => p.id === id));
      if (desconhecido) throw new NotFoundError('Plano', { planoId: desconhecido });
      const mudancas = planos
        .map((p) => ({ ...p, novo: marcados.has(p.id) ? valorCentavos : 0 }))
        .filter((p) => p.novo !== p.caucaoCentavos);
      for (const p of mudancas) await tx.plano.update({ where: { id: p.id, tenantId: ctx.tenantId }, data: { caucaoCentavos: p.novo } });
      const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId } });
      const cfg = (tenant.configuracoes && typeof tenant.configuracoes === 'object' ? tenant.configuracoes : {}) as Record<string, unknown>;
      await tx.tenant.update({ where: { id: ctx.tenantId }, data: { configuracoes: { ...cfg, caucaoPadraoCentavos: valorCentavos } } });
      await registrarAuditoria(tx, ctx.audit, {
        acao: 'CAUCAO_PLANOS_ATUALIZADA',
        entidade: 'Plano',
        entidadeId: ctx.tenantId,
        antes: mudancas.map((p) => ({ plano: p.nome, caucaoCentavos: p.caucaoCentavos })),
        depois: { valorCentavos, planos: mudancas.map((p) => ({ plano: p.nome, caucaoCentavos: p.novo })) },
      });
      return { valorCentavos, alterados: mudancas.length, comCaucao: planoIds.length };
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
