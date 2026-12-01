import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import {
  cadastroClienteSchema,
  errorResponseSchema,
  loginBodySchema,
  loginResponseSchema,
  recuperarSenhaSchema,
  redefinirSenhaSchema,
  trocarSenhaSchema,
  normalizarCpf,
} from '@mobloc/shared';
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from '@/lib/errors';
import { isUniqueViolation } from '@/lib/prisma';
import { erros, security } from '@/lib/route-schemas';
import { AuthRepository } from './repository';
import { AuthService, hashSenha } from './service';

/** Token de redefinição: JWT curto amarrado a um trecho do hash atual (invalida após troca de senha). */
const fingerprint = (senhaHash: string) => senhaHash.slice(-12);

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = new AuthService(new AuthRepository(app.prisma), (p) => app.jwt.sign(p));
  const tags = ['Auth'];

  app.post(
    '/login',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { tags, summary: 'Login por e-mail ou CPF + senha', body: loginBodySchema, response: { 200: loginResponseSchema, 400: errorResponseSchema, 401: errorResponseSchema } },
    },
    async (req) => service.login(req.body),
  );

  app.post(
    '/cadastro',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Cadastro do cliente (app) — cria usuário CLIENTE com KYC pendente',
        body: cadastroClienteSchema,
        response: { 201: loginResponseSchema, ...erros },
      },
    },
    async (req, reply) => {
      const b = req.body;
      const tenant = await app.prisma.tenant.findUnique({ where: { slug: b.tenantSlug } });
      if (!tenant || !tenant.ativo) throw new NotFoundError('Empresa');
      try {
        const user = await app.prisma.$transaction(async (tx) => {
          const u = await tx.user.create({
            data: { tenantId: tenant.id, nome: b.nome, email: b.email, cpf: b.cpf, telefone: b.telefone, senhaHash: await hashSenha(b.senha), role: 'CLIENTE' },
          });
          await tx.clienteProfile.create({
            data: {
              tenantId: tenant.id,
              userId: u.id,
              dataNascimento: b.dataNascimento,
              ...b.endereco,
              cnhNumero: b.cnhNumero,
              cnhValidade: b.cnhValidade,
              termosVersao: b.termosVersao,
              consentimentoLgpdEm: new Date(),
            },
          });
          await tx.auditLog.create({ data: { tenantId: tenant.id, usuarioId: u.id, acao: 'CLIENTE_CADASTRADO', entidade: 'User', entidadeId: u.id, ip: req.ip, depois: { termosVersao: b.termosVersao, consentimentoLgpd: true } } });
          return u;
        });
        const payload = { sub: user.id, tenantId: tenant.id, role: 'CLIENTE' as const, nome: user.nome };
        return reply.status(201).send({ token: app.jwt.sign(payload), user: { id: user.id, nome: user.nome, email: user.email, role: 'CLIENTE', tenantId: tenant.id } });
      } catch (err) {
        if (isUniqueViolation(err)) throw new ConflictError('Já existe cadastro com este e-mail ou CPF', 'CLIENTE_DUPLICADO');
        throw err;
      }
    },
  );

  app.post(
    '/recuperar-senha',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: { tags, summary: 'Envia link/código de redefinição por e-mail e SMS/WhatsApp', body: recuperarSenhaSchema, response: { 202: z.object({ ok: z.literal(true) }) } },
    },
    async (req, reply) => {
      const tenant = await app.prisma.tenant.findUnique({ where: { slug: req.body.tenantSlug } });
      const login = req.body.login.trim();
      const user = tenant
        ? await app.prisma.user.findFirst({
            where: { tenantId: tenant.id, deletedAt: null, ativo: true, ...(login.includes('@') ? { email: login.toLowerCase() } : { cpf: normalizarCpf(login) }) },
          })
        : null;
      if (user) {
        const token = app.jwt.sign({ sub: user.id, tenantId: user.tenantId, role: user.role, nome: user.nome, proposito: 'reset', fp: fingerprint(user.senhaHash) } as never, { expiresIn: '30m' });
        await app.notifier.notificar({
          tenantId: user.tenantId,
          userId: user.id,
          tipo: 'RECUPERAR_SENHA',
          titulo: 'Redefinição de senha Mobloc',
          corpo: `Use este link em até 30 minutos: ${app.env.APP_URL}/redefinir-senha?token=${token}`,
          canais: ['EMAIL', 'WHATSAPP'],
        });
      }
      // Resposta idêntica exista ou não o usuário (não revela cadastro).
      return reply.status(202).send({ ok: true });
    },
  );

  app.post(
    '/redefinir-senha',
    { schema: { tags, summary: 'Redefine a senha com o token recebido', body: redefinirSenhaSchema, response: { 200: z.object({ ok: z.literal(true) }), ...erros } } },
    async (req) => {
      let payload: { sub: string; proposito?: string; fp?: string };
      try {
        payload = app.jwt.verify(req.body.token);
      } catch {
        throw new UnauthorizedError('Token inválido ou expirado', 'TOKEN_INVALIDO');
      }
      if (payload.proposito !== 'reset') throw new UnauthorizedError('Token inválido', 'TOKEN_INVALIDO');
      const user = await app.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || fingerprint(user.senhaHash) !== payload.fp) throw new UnauthorizedError('Token já utilizado', 'TOKEN_INVALIDO');
      await app.prisma.user.update({ where: { id: user.id }, data: { senhaHash: await hashSenha(req.body.senha) } });
      await app.prisma.auditLog.create({ data: { tenantId: user.tenantId, usuarioId: user.id, acao: 'SENHA_REDEFINIDA', entidade: 'User', entidadeId: user.id, ip: req.ip } });
      return { ok: true as const };
    },
  );

  app.post(
    '/trocar-senha',
    { preHandler: app.authenticate, schema: { tags, summary: 'Troca a senha do usuário logado', security, body: trocarSenhaSchema, response: { 200: z.object({ ok: z.literal(true) }), ...erros } } },
    async (req) => {
      const user = await app.prisma.user.findUnique({ where: { id: req.user.sub } });
      if (!user || !(await bcrypt.compare(req.body.senhaAtual, user.senhaHash))) throw new ValidationError('Senha atual incorreta', undefined, 'SENHA_INCORRETA');
      await app.prisma.user.update({ where: { id: user.id }, data: { senhaHash: await hashSenha(req.body.novaSenha) } });
      return { ok: true as const };
    },
  );
};
