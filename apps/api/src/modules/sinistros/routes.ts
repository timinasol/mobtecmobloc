import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { idParamSchema, podeTransicionarMoto, Role, sinistroCreateSchema, sinistroUpdateSchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { NotFoundError, ValidationError } from '@/lib/errors';
import { chaveDoTenant } from '@/lib/storage-keys';
import { registrarAuditoria } from '@/modules/audit/audit.service';

/** Sinistros e ocorrências (roubo/furto, acidente). Moto vai para SINISTRADA. */
export const sinistroRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Sinistros'];
  const gerir = app.requireRole(Role.ADMIN, Role.OPERACAO, Role.ATENDIMENTO);

  app.get('/', { preHandler: app.requireRole(Role.ADMIN, Role.OPERACAO, Role.ATENDIMENTO, Role.FINANCEIRO), schema: { tags, summary: 'Listar sinistros', security, querystring: z.object({ status: z.enum(['ABERTO', 'EM_ANALISE', 'ENCERRADO']).optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.sinistro.findMany({ where: { tenantId, ...(req.query.status ? { status: req.query.status } : {}) }, include: { moto: { select: { chassi: true, modelo: true } }, locacao: { select: { id: true, cliente: { select: { nome: true } } } } }, orderBy: { ocorridoEm: 'desc' }, take: 200 });
  });

  app.post('/', { preHandler: gerir, schema: { tags, summary: 'Registrar sinistro (B.O., anexos)', security, body: sinistroCreateSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    if (req.body.anexos.some((a) => !chaveDoTenant(a.storageKey, ctx.tenantId))) throw new ValidationError('Anexo inválido');
    const r = await ctx.db.$transaction(async (tx) => {
      const moto = await tx.moto.findFirst({ where: { id: req.body.motoId, tenantId: ctx.tenantId } });
      if (!moto) throw new NotFoundError('Moto');
      const s = await tx.sinistro.create({ data: { ...req.body, tenantId: ctx.tenantId, anexos: req.body.anexos } });
      if (podeTransicionarMoto(moto.status, 'SINISTRADA')) await tx.moto.update({ where: { id: moto.id, tenantId: ctx.tenantId }, data: { status: 'SINISTRADA' } });
      await registrarAuditoria(tx, ctx.audit, { acao: 'SINISTRO_REGISTRADO', entidade: 'Sinistro', entidadeId: s.id, depois: { tipo: s.tipo, motoId: moto.id, statusAnterior: moto.status } });
      return s;
    });
    return reply.status(201).send(r);
  });

  app.patch('/:id', { preHandler: gerir, schema: { tags, summary: 'Atualizar sinistro (status, impacto financeiro)', security, params: idParamSchema, body: sinistroUpdateSchema } }, async (req) => {
    const ctx = requestContext(req);
    const antes = await ctx.db.sinistro.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId } });
    if (!antes) throw new NotFoundError('Sinistro');
    const s = await ctx.db.sinistro.update({ where: { id: antes.id, tenantId: ctx.tenantId }, data: { ...req.body, ...(req.body.status === 'ENCERRADO' ? { encerradoEm: new Date() } : {}) } });
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'SINISTRO_ATUALIZADO', entidade: 'Sinistro', entidadeId: s.id, antes, depois: req.body });
    return s;
  });
};
