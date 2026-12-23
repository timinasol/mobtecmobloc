import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { codigoConvenioCreateSchema, convenioCreateSchema, convenioUpdateSchema, idParamSchema, liberarConvenioSchema, resgatarCodigoConvenioSchema, Role } from '@mobloc/shared';
import { BusinessRuleError, NotFoundError } from '@/lib/errors';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { conveniosDoCliente, formatarCodigoConvenio, gerarCodigoConvenio, liberarParaCliente, resgatarCodigo } from './service';

const convenioSchema = z.object({
  id: z.string(),
  nome: z.string(),
  descricao: z.string().nullable(),
  ativo: z.boolean(),
  planos: z.number().int(),
  acessosValidos: z.number().int(),
});

/**
 * Convênios: parceiros com planos exclusivos (ex.: hóspedes do Palace Hotel).
 * A recepção do hotel entrega um código (gerado aqui) ou a equipe libera na ficha do cliente.
 * TODO(integracao): consultar a hospedagem direto no PMS do hotel (Bitz Softwares) quando a Bitz liberar acesso à API.
 */
export const convenioRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Convênios'];
  const gerir = app.requirePermission('planos.gerenciar');
  const liberar = app.requirePermission('clientes.convenio');
  const ver = app.requirePermission(['planos.gerenciar', 'clientes.convenio', 'clientes.ver']);

  app.get('/', { preHandler: ver, schema: { tags, summary: 'Listar convênios', security, response: { 200: z.array(convenioSchema), ...erros } } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const agora = new Date();
    const lista = await db.convenio.findMany({
      where: { tenantId, deletedAt: null },
      include: { _count: { select: { planos: { where: { deletedAt: null } }, acessos: { where: { revogadoEm: null, validoAte: { gt: agora } } } } } },
      orderBy: { nome: 'asc' },
    });
    return lista.map((c) => ({ id: c.id, nome: c.nome, descricao: c.descricao, ativo: c.ativo, planos: c._count.planos, acessosValidos: c._count.acessos }));
  });

  app.post('/', { preHandler: gerir, schema: { tags, summary: 'Criar convênio', security, body: convenioCreateSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    const c = await ctx.db.$transaction(async (tx) => {
      const novo = await tx.convenio.create({ data: { ...req.body, tenantId: ctx.tenantId } });
      await registrarAuditoria(tx, ctx.audit, { acao: 'CONVENIO_CRIADO', entidade: 'Convenio', entidadeId: novo.id, depois: novo });
      return novo;
    });
    return reply.status(201).send(c);
  });

  app.patch('/:id', { preHandler: gerir, schema: { tags, summary: 'Editar ou desativar convênio', security, params: idParamSchema, body: convenioUpdateSchema } }, async (req) => {
    const ctx = requestContext(req);
    const antes = await ctx.db.convenio.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, deletedAt: null } });
    if (!antes) throw new NotFoundError('Convênio');
    return ctx.db.$transaction(async (tx) => {
      const c = await tx.convenio.update({ where: { id: antes.id, tenantId: ctx.tenantId }, data: req.body });
      await registrarAuditoria(tx, ctx.audit, { acao: 'CONVENIO_ATUALIZADO', entidade: 'Convenio', entidadeId: c.id, antes, depois: c });
      return c;
    });
  });

  app.get('/:id/codigos', { preHandler: liberar, schema: { tags, summary: 'Últimos códigos de hóspede do convênio', security, params: idParamSchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const codigos = await db.codigoConvenio.findMany({ where: { tenantId, convenioId: req.params.id }, orderBy: { createdAt: 'desc' }, take: 50 });
    return codigos.map((c) => ({ id: c.id, codigo: formatarCodigoConvenio(c.codigo), validoAte: c.validoAte, referencia: c.referencia, usadoEm: c.usadoEm, createdAt: c.createdAt }));
  });

  app.post('/:id/codigos', { preHandler: liberar, schema: { tags, summary: 'Gerar códigos de hóspede (válidos até o check-out, uso único)', security, params: idParamSchema, body: codigoConvenioCreateSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    const convenio = await ctx.db.convenio.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, deletedAt: null } });
    if (!convenio || !convenio.ativo) throw new NotFoundError('Convênio');
    if (req.body.validoAte <= new Date()) throw new BusinessRuleError('A validade precisa ser no futuro (data do check-out).', 'VALIDADE_PASSADA');
    const criados = await ctx.db.$transaction(async (tx) => {
      const out = [];
      for (let i = 0; i < req.body.quantidade; i++) {
        out.push(await tx.codigoConvenio.create({ data: { tenantId: ctx.tenantId, convenioId: convenio.id, codigo: gerarCodigoConvenio(), validoAte: req.body.validoAte, referencia: req.body.referencia ?? null, criadoPorId: ctx.userId } }));
      }
      await registrarAuditoria(tx, ctx.audit, { acao: 'CONVENIO_CODIGOS_GERADOS', entidade: 'Convenio', entidadeId: convenio.id, depois: { quantidade: out.length, validoAte: req.body.validoAte, referencia: req.body.referencia } });
      return out;
    });
    return reply.status(201).send(criados.map((c) => ({ id: c.id, codigo: formatarCodigoConvenio(c.codigo), validoAte: c.validoAte, referencia: c.referencia })));
  });

  app.post('/:id/codigos/:codigoId/cancelar', { preHandler: liberar, schema: { tags, summary: 'Cancelar código ainda não usado', security, params: z.object({ id: z.string(), codigoId: z.string() }) } }, async (req) => {
    const ctx = requestContext(req);
    const r = await ctx.db.codigoConvenio.updateMany({ where: { id: req.params.codigoId, convenioId: req.params.id, tenantId: ctx.tenantId, usadoEm: null }, data: { validoAte: new Date() } });
    if (!r.count) throw new NotFoundError('Código');
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'CONVENIO_CODIGO_CANCELADO', entidade: 'CodigoConvenio', entidadeId: req.params.codigoId });
    return { ok: true };
  });

  app.get('/acessos', { preHandler: ver, schema: { tags, summary: 'Convênios liberados para um cliente', security, querystring: z.object({ clienteId: z.string() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.acessoConvenio.findMany({
      where: { tenantId, clienteId: req.query.clienteId, revogadoEm: null, validoAte: { gt: new Date() } },
      include: { convenio: { select: { id: true, nome: true } } },
      orderBy: { validoAte: 'desc' },
    });
  });

  app.post('/acessos', { preHandler: liberar, schema: { tags, summary: 'Liberar os planos do convênio para o cliente até a data informada', security, body: liberarConvenioSchema.extend({ clienteId: z.string() }) } }, async (req, reply) => {
    const ctx = requestContext(req);
    return reply.status(201).send(await liberarParaCliente(ctx.db, ctx.tenantId, req.body, ctx.audit));
  });

  app.post('/acessos/:id/revogar', { preHandler: liberar, schema: { tags, summary: 'Tirar o acesso do cliente aos planos do convênio', security, params: idParamSchema } }, async (req) => {
    const ctx = requestContext(req);
    const r = await ctx.db.acessoConvenio.updateMany({ where: { id: req.params.id, tenantId: ctx.tenantId, revogadoEm: null }, data: { revogadoEm: new Date() } });
    if (!r.count) throw new NotFoundError('Acesso');
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'CONVENIO_ACESSO_REVOGADO', entidade: 'AcessoConvenio', entidadeId: req.params.id });
    return { ok: true };
  });
};

/** Webapp do cliente: convênios liberados e resgate do código da recepção. */
export const meConvenioRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['App do cliente'];
  const cliente = app.requireRole(Role.CLIENTE);

  app.get('/convenios', { preHandler: cliente, schema: { tags, summary: 'Meus convênios liberados (planos exclusivos)', security } }, async (req) => {
    const { db, tenantId, userId } = requestContext(req);
    const ids = await conveniosDoCliente(db, tenantId, userId);
    if (!ids.length) return [];
    const acessos = await db.acessoConvenio.findMany({ where: { tenantId, clienteId: userId, convenioId: { in: ids }, revogadoEm: null, validoAte: { gt: new Date() } }, include: { convenio: { select: { id: true, nome: true } } }, orderBy: { validoAte: 'desc' } });
    const porConvenio = new Map<string, { id: string; nome: string; validoAte: Date }>();
    for (const a of acessos) if (!porConvenio.has(a.convenioId)) porConvenio.set(a.convenioId, { id: a.convenio.id, nome: a.convenio.nome, validoAte: a.validoAte });
    return [...porConvenio.values()];
  });

  app.post('/convenios/codigo', { preHandler: cliente, config: { rateLimit: { max: 10, timeWindow: '15 minutes' } }, schema: { tags, summary: 'Usar o código de hóspede entregue pela recepção do hotel', security, body: resgatarCodigoConvenioSchema } }, async (req) => {
    const ctx = requestContext(req);
    return resgatarCodigo(ctx.db, ctx.tenantId, ctx.userId, req.body.codigo, ctx.audit);
  });
};
