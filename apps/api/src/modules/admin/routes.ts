import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { configuracoesUpdateSchema, lerConfiguracoesTenant, paginacaoQuerySchema, Role, TENANT_CONFIG_PADRAO } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { ConflictError } from '@/lib/errors';
import { isUniqueViolation } from '@/lib/prisma';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { hashSenha } from '@/modules/auth/service';

/** Configurações do tenant, auditoria e gestão de tenants (SaaS). */
export const adminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/configuracoes', { preHandler: app.requirePermission('configuracoes.ver'), schema: { tags: ['Configurações'], summary: 'Dados da empresa e parâmetros (tolerância, reserva, bateria mínima...)', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    return {
      empresa: { id: t.id, nome: t.nome, cnpj: t.cnpj, slug: t.slug },
      parametros: lerConfiguracoesTenant(t.configuracoes),
      // O que vale para esta empresa: o configurado no painel (Integrações) ou o padrão do servidor.
      integracoes: {
        rastreamento: (await app.integracoes.ativoNoPainel(tenantId, 'traccar')) ? 'traccar' : app.tracker.provider,
        pagamentos: (await app.integracoes.ativoNoPainel(tenantId, 'pagarme')) ? 'pagarme' : app.payment.provider,
        assinatura: (await app.integracoes.ativoNoPainel(tenantId, 'clicksign')) ? 'clicksign' : (app.signature?.provider ?? 'interno'),
        armazenamento: app.storage.provider,
        notificacoes: (await app.integracoes.ativoNoPainel(tenantId, 'whatsapp')) || (await app.integracoes.ativoNoPainel(tenantId, 'email')) ? 'real' : app.env.NOTIFICATION_PROVIDER,
      },
    };
  });

  app.patch('/configuracoes', { preHandler: app.requirePermission('configuracoes.editar'), schema: { tags: ['Configurações'], summary: 'Alterar parâmetros (auditado)', security, body: configuracoesUpdateSchema } }, async (req) => {
    const ctx = requestContext(req);
    const t = await ctx.db.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId } });
    const antes = lerConfiguracoesTenant(t.configuracoes);
    const depois = { ...antes, ...req.body };
    await ctx.db.tenant.update({ where: { id: ctx.tenantId }, data: { configuracoes: depois } });
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'CONFIGURACOES_ALTERADAS', entidade: 'Tenant', entidadeId: ctx.tenantId, antes, depois });
    return depois;
  });

  app.get('/auditoria', { preHandler: app.requirePermission('auditoria.ver'), schema: { tags: ['Auditoria'], summary: 'Trilha de auditoria (filtro por usuário/entidade/ação/data)', security, querystring: paginacaoQuerySchema.extend({ usuarioId: z.string().optional(), entidade: z.string().optional(), entidadeId: z.string().optional(), acao: z.string().optional(), de: z.coerce.date().optional(), ate: z.coerce.date().optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const q = req.query;
    const where = {
      tenantId,
      ...(q.usuarioId ? { usuarioId: q.usuarioId } : {}),
      ...(q.entidade ? { entidade: q.entidade } : {}),
      ...(q.entidadeId ? { entidadeId: q.entidadeId } : {}),
      ...(q.acao ? { acao: { contains: q.acao.toUpperCase() } } : {}),
      ...(q.de || q.ate ? { criadoEm: { ...(q.de ? { gte: q.de } : {}), ...(q.ate ? { lte: q.ate } : {}) } } : {}),
    };
    const [data, total] = await Promise.all([db.auditLog.findMany({ where, include: { usuario: { select: { nome: true, role: true } } }, orderBy: { criadoEm: 'desc' }, ...toSkipTake(q) }), db.auditLog.count({ where })]);
    return { data, meta: buildMeta(q, total) };
  });

  // Log do usuário: acessos (login, senha errada, saída, telas) + ações auditadas, numa linha do tempo só.
  app.get('/atividades', { preHandler: app.requirePermission(['auditoria.ver', 'usuarios.gerenciar']), schema: { tags: ['Auditoria'], summary: 'Log de atividade da equipe: acessos e ações, do mais novo ao mais antigo (cursor `antes`)', security, querystring: z.object({ usuarioId: z.string().optional(), tipo: z.enum(['ACESSOS', 'TELAS', 'ACOES']).optional(), antes: z.coerce.date().optional(), limite: z.coerce.number().int().min(10).max(100).default(50) }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const q = req.query;
    const base = { tenantId, ...(q.usuarioId ? { usuarioId: q.usuarioId } : {}), ...(q.antes ? { criadoEm: { lt: q.antes } } : {}) };
    const usuario = { select: { id: true, nome: true, role: true } } as const;
    const [acessos, acoes] = await Promise.all([
      q.tipo === 'ACOES' ? [] : db.atividadeUsuario.findMany({ where: { ...base, ...(q.tipo === 'TELAS' ? { tipo: 'TELA' as const } : q.tipo === 'ACESSOS' ? { tipo: { not: 'TELA' as const } } : {}) }, include: { usuario }, orderBy: { criadoEm: 'desc' }, take: q.limite }),
      q.tipo && q.tipo !== 'ACOES' ? [] : db.auditLog.findMany({ where: { ...base, usuarioId: q.usuarioId ?? { not: null } }, include: { usuario }, orderBy: { criadoEm: 'desc' }, take: q.limite }),
    ]);
    const itens = [
      ...acessos.map((a) => ({ id: a.id, origem: 'ACESSO' as const, tipo: a.tipo as string, descricao: a.descricao, entidade: null, entidadeId: null, ip: a.ip, dispositivo: a.dispositivo, criadoEm: a.criadoEm, usuario: a.usuario })),
      ...acoes.map((a) => ({ id: a.id, origem: 'ACAO' as const, tipo: a.acao, descricao: null, entidade: a.entidade, entidadeId: a.entidadeId, ip: a.ip, dispositivo: null, criadoEm: a.criadoEm, usuario: a.usuario })),
    ]
      .sort((x, y) => y.criadoEm.getTime() - x.criadoEm.getTime())
      .slice(0, q.limite);
    const cheio = acessos.length === q.limite || acoes.length === q.limite;
    // Na primeira página, a equipe para o filtro por pessoa (quem só tem auditoria.ver não lista usuários).
    const equipe = q.antes ? undefined : await db.user.findMany({ where: { role: { not: 'CLIENTE' }, deletedAt: null }, select: { id: true, nome: true, role: true, ativo: true }, orderBy: { nome: 'asc' } });
    return { data: itens, proximo: cheio && itens.length ? itens[itens.length - 1]!.criadoEm : null, equipe };
  });

  // ─── SaaS: tenants (somente SUPER_ADMIN) ───
  const superAdmin = app.requireRole(Role.SUPER_ADMIN);
  app.get('/tenants', { preHandler: superAdmin, schema: { tags: ['SaaS'], summary: 'Listar empresas (tenants)', security } }, async () =>
    app.prisma.tenant.findMany({ select: { id: true, nome: true, cnpj: true, slug: true, ativo: true, createdAt: true, _count: { select: { motos: true, users: true } } }, orderBy: { nome: 'asc' } }),
  );

  app.post('/tenants', { preHandler: superAdmin, schema: { tags: ['SaaS'], summary: 'Criar empresa + administrador inicial', security, body: z.object({ nome: z.string().min(2), cnpj: z.string().regex(/^\d{14}$/), slug: z.string().regex(/^[a-z0-9-]{2,40}$/), admin: z.object({ nome: z.string().min(2), email: z.string().email(), senha: z.string().min(8) }) }) } }, async (req, reply) => {
    try {
      const r = await app.prisma.$transaction(async (tx) => {
        const t = await tx.tenant.create({ data: { nome: req.body.nome, cnpj: req.body.cnpj, slug: req.body.slug, configuracoes: TENANT_CONFIG_PADRAO } });
        const u = await tx.user.create({ data: { tenantId: t.id, nome: req.body.admin.nome, email: req.body.admin.email.toLowerCase(), senhaHash: await hashSenha(req.body.admin.senha), role: 'ADMIN' } });
        await tx.auditLog.create({ data: { tenantId: t.id, usuarioId: req.user.sub, acao: 'TENANT_CRIADO', entidade: 'Tenant', entidadeId: t.id, depois: { nome: t.nome, adminId: u.id } } });
        return { tenant: t, adminId: u.id };
      });
      return reply.status(201).send(r);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError('CNPJ ou slug já em uso', 'TENANT_DUPLICADO');
      throw err;
    }
  });

  app.patch('/tenants/:id', { preHandler: superAdmin, schema: { tags: ['SaaS'], summary: 'Ativar/desativar empresa', security, params: z.object({ id: z.string() }), body: z.object({ ativo: z.boolean() }) } }, async (req) => {
    const t = await app.prisma.tenant.update({ where: { id: req.params.id }, data: { ativo: req.body.ativo } });
    return { id: t.id, ativo: t.ativo };
  });
};
