import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CATALOGO_PERMISSOES,
  lerMatrizPermissoes,
  gravarMatrizPermissoes,
  TODAS_PERMISSOES,
  PERFIS_CONFIGURAVEIS,
  PERMISSOES_PADRAO,
  permissoesDoPerfil,
  permissoesUpdateSchema,
  Role,
} from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { registrarAuditoria } from '@/modules/audit/audit.service';

const tags = ['Permissões'];

const matrizResponse = z.object({
  catalogo: z.array(z.object({ chave: z.string(), grupo: z.string(), tipo: z.enum(['tela', 'acao']), rotulo: z.string() })),
  perfis: z.array(
    z.object({
      perfil: z.string(),
      permissoes: z.array(z.string()),
      padrao: z.array(z.string()),
      personalizado: z.boolean(),
    }),
  ),
});

/** Permissões por perfil, editáveis pelo ADMIN da empresa. */
export const permissaoRoutes: FastifyPluginAsyncZod = async (app) => {
  // Só o ADMIN edita a matriz (não é uma permissão delegável, para ninguém se autopromover).
  const admin = app.requireRole(Role.ADMIN);

  app.get(
    '/minhas',
    {
      preHandler: app.authenticate,
      schema: {
        tags,
        summary: 'Permissões efetivas do usuário logado (o painel usa para montar o menu e os botões)',
        security,
        response: { 200: z.object({ role: z.nativeEnum(Role), permissoes: z.array(z.string()) }), ...erros },
      },
    },
    async (req) => ({ role: req.user.role, permissoes: await app.permissoes.doPerfil(req.user.tenantId, req.user.role) }),
  );

  const montar = (salvo: unknown) => {
    const matriz = lerMatrizPermissoes(salvo);
    return {
      catalogo: CATALOGO_PERMISSOES.map(({ chave, grupo, tipo, rotulo }) => ({ chave, grupo, tipo, rotulo })),
      perfis: PERFIS_CONFIGURAVEIS.map((perfil) => ({
        perfil,
        permissoes: permissoesDoPerfil(perfil, matriz),
        padrao: PERMISSOES_PADRAO[perfil],
        personalizado: matriz[perfil] !== undefined,
      })),
    };
  };

  app.get(
    '/',
    { preHandler: admin, schema: { tags, summary: 'Matriz de permissões por perfil (catálogo, valores atuais e padrões)', security, response: { 200: matrizResponse, ...erros } } },
    async (req) => {
      const { db, tenantId } = requestContext(req);
      const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { permissoes: true } });
      return montar(t.permissoes);
    },
  );

  app.put(
    '/',
    {
      preHandler: admin,
      schema: {
        tags,
        summary: 'Salvar permissões de um ou mais perfis (auditado)',
        description:
          'Para cada perfil enviado, a lista substitui a anterior por completo; `null` volta o perfil ao padrão do sistema. ' +
          'ADMIN tem sempre acesso total e não entra na matriz. Vale para novas requisições em até 30 s.',
        security,
        body: permissoesUpdateSchema,
        response: { 200: matrizResponse, ...erros },
      },
    },
    async (req) => {
      const ctx = requestContext(req);
      const t = await ctx.db.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId }, select: { permissoes: true } });
      const antes = lerMatrizPermissoes(t.permissoes);
      const depois = { ...antes };
      for (const [perfil, lista] of Object.entries(req.body.perfis) as Array<[keyof typeof depois, string[] | null | undefined]>) {
        if (lista === undefined) continue;
        if (lista === null) delete depois[perfil];
        else depois[perfil] = lerMatrizPermissoes({ [perfil]: lista, _conhecidas: TODAS_PERMISSOES })[perfil];
      }
      await ctx.db.$transaction(async (tx) => {
        await tx.tenant.update({ where: { id: ctx.tenantId }, data: { permissoes: gravarMatrizPermissoes(depois) } });
        await registrarAuditoria(tx, ctx.audit, { acao: 'PERMISSOES_ALTERADAS', entidade: 'Tenant', entidadeId: ctx.tenantId, antes, depois });
      });
      app.permissoes.invalidar(ctx.tenantId);
      return montar(depois);
    },
  );
};
