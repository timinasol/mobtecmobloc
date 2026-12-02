import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { CATALOGO_INTEGRACOES, integracaoSalvarSchema, isProvedorId, provedorIntegracao, Role, validarValoresIntegracao, type ProvedorId, type ProvedorIntegracao } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { NotFoundError, ValidationError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { testarConexao } from './conexao';

const tags = ['Integrações'];
const provedorParam = z.object({ provedor: z.string() });

const visaoSchema = z.object({
  provedor: z.string(),
  origem: z.enum(['painel', 'env', 'nenhuma']),
  ativo: z.boolean(),
  valores: z.record(z.string(), z.string()),
  segredos: z.record(z.string(), z.object({ preenchido: z.boolean(), final: z.string().nullable() })),
  ultimoTeste: z.object({ em: z.string(), ok: z.boolean(), mensagem: z.string() }).nullable(),
  atualizadoEm: z.string().nullable(),
});

const catalogoSchema = z.array(
  z.object({
    id: z.string(),
    nome: z.string(),
    categoria: z.string(),
    descricao: z.string(),
    funcional: z.boolean(),
    testavel: z.boolean(),
    campos: z.array(
      z.object({
        chave: z.string(),
        rotulo: z.string(),
        tipo: z.string(),
        obrigatorio: z.boolean().optional(),
        dica: z.string().optional(),
        padrao: z.string().optional(),
        opcoes: z.array(z.object({ valor: z.string(), rotulo: z.string() })).optional(),
      }),
    ),
  }),
);

function provedorDe(id: string): ProvedorId {
  if (!isProvedorId(id)) throw new NotFoundError('Integração', { provedor: id });
  return id;
}

/** Configurações → Integrações. Só o ADMIN: são credenciais da empresa. */
export const integracaoRoutes: FastifyPluginAsyncZod = async (app) => {
  const admin = app.requireRole(Role.ADMIN);
  const service = app.integracoes.service;

  app.get(
    '/',
    {
      preHandler: admin,
      schema: {
        tags,
        summary: 'Catálogo de integrações e o que está configurado na empresa (segredos mascarados)',
        security,
        response: { 200: z.object({ catalogo: catalogoSchema, integracoes: z.array(visaoSchema) }), ...erros },
      },
    },
    async (req) => {
      const { tenantId } = requestContext(req);
      const catalogo = (CATALOGO_INTEGRACOES as readonly ProvedorIntegracao[]).map((p) => ({
        ...p,
        campos: p.campos.map((c) => ({ ...c, opcoes: c.opcoes?.map((o) => ({ ...o })) })),
      }));
      return { catalogo, integracoes: await service.listarVisao(tenantId) };
    },
  );

  app.put(
    '/:provedor',
    {
      preHandler: admin,
      schema: {
        tags,
        summary: 'Salvar uma integração (auditado; segredos cifrados)',
        description:
          'Segredo em branco ou ausente mantém o valor salvo; `null` apaga. Com `ativo: true` a configuração passa a valer para a empresa ' +
          '(Traccar, Pagar.me, Clicksign, WhatsApp e e-mail substituem o .env em até 30 s). Omie, Stone, banco e ERP Genesis por enquanto só guardam as credenciais.',
        security,
        params: provedorParam,
        body: integracaoSalvarSchema,
        response: { 200: visaoSchema, ...erros },
      },
    },
    async (req) => {
      const ctx = requestContext(req);
      const provedor = provedorDe(req.params.provedor);
      const { antes, depois } = await service.salvar(ctx.tenantId, provedor, req.body, req.user.sub);
      await registrarAuditoria(ctx.db, ctx.audit, { acao: 'INTEGRACAO_SALVA', entidade: 'Integracao', entidadeId: provedor, antes, depois });
      return (await service.listarVisao(ctx.tenantId)).find((i) => i.provedor === provedor)!;
    },
  );

  app.post(
    '/:provedor/testar',
    {
      preHandler: admin,
      schema: {
        tags,
        summary: 'Testar a conexão (com o que está no formulário, mesclado aos segredos salvos)',
        description: 'Só leitura: não cria nada no sistema externo. Se a integração já estiver salva, guarda o resultado do teste.',
        security,
        params: provedorParam,
        body: z.object({ valores: integracaoSalvarSchema.shape.valores.default({}) }),
        response: { 200: z.object({ ok: z.boolean(), mensagem: z.string() }), ...erros },
      },
    },
    async (req) => {
      const { tenantId } = requestContext(req);
      const provedor = provedorDe(req.params.provedor);
      if (!provedorIntegracao(provedor).testavel) return { ok: false, mensagem: 'Teste de conexão ainda não disponível para esta integração.' };
      const { valores, atual } = await service.mesclar(tenantId, provedor, req.body.valores);
      const faltando = validarValoresIntegracao(provedor, valores);
      if (Object.keys(faltando).length) throw new ValidationError('Preencha os campos antes de testar', faltando);
      const r = await testarConexao(app.integracoes, provedor, valores, app.integracoes.fetchImpl);
      if (atual) await service.registrarTeste(tenantId, provedor, r.ok, r.mensagem);
      return r;
    },
  );

  app.delete(
    '/:provedor',
    {
      preHandler: admin,
      schema: { tags, summary: 'Remover a integração da empresa (volta a valer o .env, se houver)', security, params: provedorParam, response: { 204: z.null(), ...erros } },
    },
    async (req, reply) => {
      const ctx = requestContext(req);
      const provedor = provedorDe(req.params.provedor);
      await service.remover(ctx.tenantId, provedor);
      await registrarAuditoria(ctx.db, ctx.audit, { acao: 'INTEGRACAO_REMOVIDA', entidade: 'Integracao', entidadeId: provedor });
      return reply.status(204).send(null);
    },
  );
};
