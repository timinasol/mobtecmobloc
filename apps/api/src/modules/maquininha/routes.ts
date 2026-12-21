import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { cobrarMaquininhaSchema, FormaMaquininha, idParamSchema, StatusCobrancaMaquininha } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { criarPagamentoService } from '@/modules/pagamentos/routes';
import { MaquininhaService, semResposta } from './service';

export function criarMaquininhaService(app: Parameters<FastifyPluginAsyncZod>[0]) {
  return new MaquininhaService({ prisma: app.prisma, maquininha: (t) => app.integracoes.maquininha(t), pagamentos: criarPagamentoService(app), log: app.log });
}

const forma = z.nativeEnum(FormaMaquininha).nullable();
const cobrancaSchema = z.object({
  id: z.string(),
  pagamentoId: z.string(),
  provedor: z.string(),
  pedidoId: z.string().nullable(),
  terminal: z.string().nullable(),
  forma,
  parcelas: z.number().int(),
  valorCentavos: z.number().int(),
  status: z.nativeEnum(StatusCobrancaMaquininha),
  formaPaga: forma,
  parcelasPagas: z.number().int().nullable(),
  valorPagoCentavos: z.number().int().nullable(),
  bandeira: z.string().nullable(),
  cartaoFinal: z.string().nullable(),
  autorizacao: z.string().nullable(),
  nsu: z.string().nullable(),
  terminalPago: z.string().nullable(),
  pagaEm: z.date().nullable(),
  baixadaEm: z.date().nullable(),
  erro: z.string().nullable(),
  criadoPorId: z.string().nullable(),
  sincronizadoEm: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
const comPagamento = cobrancaSchema.extend({ pagamentoStatus: z.string() });

/** Maquininha Cielo Smart no balcão (Financeiro → Receber). */
export const maquininhaRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Maquininha'];
  const service = criarMaquininhaService(app);
  const receber = app.requirePermission('pagamentos.receber');
  const statusPagamento = async (ctx: ReturnType<typeof requestContext>, pagamentoId: string) =>
    (await ctx.db.pagamento.findFirst({ where: { id: pagamentoId, tenantId: ctx.tenantId }, select: { status: true } }))?.status ?? 'PENDENTE';

  app.get(
    '/config',
    { preHandler: receber, schema: { tags, summary: 'A empresa tem maquininha integrada? Quais (nome e número lógico)?', security, response: { 200: z.object({ ativa: z.boolean(), sandbox: z.boolean(), terminais: z.array(z.object({ nome: z.string(), numero: z.string() })) }) } } },
    async (req) => service.configuracao(requestContext(req).tenantId),
  );

  app.post(
    '/cobrancas',
    {
      preHandler: receber,
      schema: {
        tags,
        summary: 'Mandar a cobrança (ou parte dela) para a maquininha',
        description: 'Cria o pedido no Cielo Order Manager já liberado para a maquininha. O cliente paga no app "Pedidos" do terminal. Auditado.',
        security,
        body: cobrarMaquininhaSchema,
        response: { 201: cobrancaSchema, ...erros, 502: erros[400] },
      },
    },
    async (req, reply) => {
      const ctx = requestContext(req);
      return reply.status(201).send(semResposta(await service.cobrar(ctx.tenantId, req.body, ctx.audit)));
    },
  );

  app.get(
    '/cobrancas',
    { preHandler: receber, schema: { tags, summary: 'Cobranças da maquininha de um pagamento (consulta a Cielo as que estão esperando)', security, querystring: z.object({ pagamentoId: z.string().min(1) }), response: { 200: z.array(cobrancaSchema) } } },
    async (req) => service.listar(requestContext(req).tenantId, req.query.pagamentoId),
  );

  app.get(
    '/cobrancas/:id',
    { preHandler: receber, schema: { tags, summary: 'Situação de uma cobrança (consulta a Cielo se estiver esperando)', security, params: idParamSchema, response: { 200: comPagamento, ...erros } } },
    async (req) => {
      const ctx = requestContext(req);
      const c = await service.sincronizar(ctx.tenantId, req.params.id);
      return { ...semResposta(c), pagamentoStatus: await statusPagamento(ctx, c.pagamentoId) };
    },
  );

  app.delete(
    '/cobrancas/:id',
    { preHandler: receber, schema: { tags, summary: 'Tirar o pedido da maquininha (antes de o cliente pagar) — auditado', security, params: idParamSchema, response: { 200: cobrancaSchema, ...erros, 502: erros[400] } } },
    async (req) => {
      const ctx = requestContext(req);
      return semResposta(await service.cancelar(ctx.tenantId, req.params.id, ctx.audit));
    },
  );

  app.post(
    '/cobrancas/:id/simular',
    { preHandler: receber, schema: { tags, summary: 'Sandbox: simular o cliente pagando na maquininha', security, params: idParamSchema, response: { 200: comPagamento, ...erros, 502: erros[400] } } },
    async (req) => {
      const ctx = requestContext(req);
      const c = await service.simular(ctx.tenantId, req.params.id);
      return { ...semResposta(c), pagamentoStatus: await statusPagamento(ctx, c.pagamentoId) };
    },
  );
};

/** Notificações da Cielo (Order Manager): status do pedido e transação realizada. */
export const webhookMaquininhaRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = criarMaquininhaService(app);
  app.post(
    '/cielo',
    {
      config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
      schema: {
        tags: ['Webhooks'],
        summary: 'Notificações da Cielo Smart (mudança de status e transação realizada)',
        description:
          'Informe à Cielo (integracaosmart@cielo.com.br, junto do pedido do Merchant ID) a URL `https://<api>/api/v1/webhooks/cielo`. ' +
          'A notificação só dispara a consulta autenticada do pedido; o resultado nunca é lido do corpo recebido. Sempre responde 200 para a Cielo não bloquear as notificações do EC.',
        body: z.unknown(),
        response: { 200: z.object({ resultado: z.string() }) },
      },
    },
    async (req) => {
      try {
        return { resultado: await service.processarWebhook(req.body) };
      } catch (err) {
        req.log.warn({ err }, 'Webhook da Cielo não processado');
        return { resultado: 'ERRO' };
      }
    },
  );
};
