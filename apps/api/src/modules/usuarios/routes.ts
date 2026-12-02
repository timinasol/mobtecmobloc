import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { idParamSchema, roleSchema, usuarioCreateSchema, usuarioListQuerySchema, usuarioUpdateSchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { ConflictError, ForbiddenError, NotFoundError } from '@/lib/errors';
import { isUniqueViolation } from '@/lib/prisma';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { hashSenha } from '@/modules/auth/service';

const usuarioSchema = z.object({
  id: z.string(),
  nome: z.string(),
  email: z.string(),
  cpf: z.string().nullable(),
  telefone: z.string().nullable(),
  role: roleSchema,
  ativo: z.boolean(),
  createdAt: z.date(),
});
const select = { id: true, nome: true, email: true, cpf: true, telefone: true, role: true, ativo: true, createdAt: true } as const;

/** Usuários internos (RBAC). Somente ADMIN (e SUPER_ADMIN). */
export const usuarioRoutes: FastifyPluginAsyncZod = async (app) => {
  const admin = app.requirePermission('usuarios.gerenciar');
  const tags = ['Usuários'];

  app.get('/', { preHandler: admin, schema: { tags, summary: 'Listar usuários internos', security, querystring: usuarioListQuerySchema, response: { 200: z.object({ data: z.array(usuarioSchema), meta: z.any() }), ...erros } } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const where = {
      tenantId,
      deletedAt: null,
      role: req.query.role ?? { not: 'CLIENTE' as const },
      ...(req.query.busca ? { OR: [{ nome: { contains: req.query.busca, mode: 'insensitive' as const } }, { email: { contains: req.query.busca.toLowerCase() } }] } : {}),
    };
    const [data, total] = await Promise.all([db.user.findMany({ where, select, orderBy: { nome: 'asc' }, ...toSkipTake(req.query) }), db.user.count({ where })]);
    return { data, meta: buildMeta(req.query, total) };
  });

  app.post('/', { preHandler: admin, schema: { tags, summary: 'Criar usuário interno', security, body: usuarioCreateSchema, response: { 201: usuarioSchema, ...erros } } }, async (req, reply) => {
    const ctx = requestContext(req);
    if (req.body.role === 'SUPER_ADMIN' && ctx.role !== 'SUPER_ADMIN') throw new ForbiddenError('Somente SUPER_ADMIN cria SUPER_ADMIN');
    const { senha, ...dados } = req.body;
    try {
      const user = await ctx.db.$transaction(async (tx) => {
        const u = await tx.user.create({ data: { ...dados, tenantId: ctx.tenantId, senhaHash: await hashSenha(senha) }, select });
        await registrarAuditoria(tx, ctx.audit, { acao: 'USUARIO_CRIADO', entidade: 'User', entidadeId: u.id, depois: u });
        return u;
      });
      return reply.status(201).send(user);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError('E-mail ou CPF já cadastrado', 'USUARIO_DUPLICADO');
      throw err;
    }
  });

  app.patch('/:id', { preHandler: admin, schema: { tags, summary: 'Atualizar usuário (perfil, ativo, senha)', security, params: idParamSchema, body: usuarioUpdateSchema, response: { 200: usuarioSchema, ...erros } } }, async (req) => {
    const ctx = requestContext(req);
    const antes = await ctx.db.user.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, deletedAt: null }, select });
    if (!antes) throw new NotFoundError('Usuário');
    if (req.body.role === 'SUPER_ADMIN' && ctx.role !== 'SUPER_ADMIN') throw new ForbiddenError('Somente SUPER_ADMIN promove a SUPER_ADMIN');
    if (req.params.id === ctx.userId && (req.body.ativo === false || (req.body.role && req.body.role !== antes.role))) {
      throw new ForbiddenError('Você não pode desativar ou trocar o próprio perfil');
    }
    const { senha, ...dados } = req.body;
    return ctx.db.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id: req.params.id, tenantId: ctx.tenantId }, data: { ...dados, ...(senha ? { senhaHash: await hashSenha(senha) } : {}) }, select });
      await registrarAuditoria(tx, ctx.audit, { acao: 'USUARIO_ATUALIZADO', entidade: 'User', entidadeId: u.id, antes, depois: { ...u, senhaAlterada: !!senha } });
      return u;
    });
  });
};
