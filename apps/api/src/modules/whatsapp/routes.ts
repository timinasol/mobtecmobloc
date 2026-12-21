import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { WhatsappService } from './service';

type App = Parameters<FastifyPluginAsyncZod>[0];

/** Um serviço por processo (chave = prisma, comum a todos os contextos do Fastify): lembra os webhooks já configurados. */
const servicos = new WeakMap<object, WhatsappService>();
export function whatsappService(app: App): WhatsappService {
  let s = servicos.get(app.prisma);
  if (!s) {
    s = new WhatsappService({
      prisma: app.prisma,
      events: app.events,
      log: app.log,
      evolution: (t) => app.integracoes.evolutionDaEmpresa(t),
      segredo: app.env.JWT_SECRET,
      webhookBaseUrl: app.env.WHATSAPP_WEBHOOK_BASE_URL,
    });
    servicos.set(app.prisma, s);
  }
  return s;
}

const tags = ['WhatsApp'];
const telefoneParam = z.object({ telefone: z.string().regex(/^\d{8,20}$/, 'Telefone só com dígitos') });
const mensagemSchema = z.object({
  id: z.string(),
  telefone: z.string(),
  nome: z.string().nullable(),
  deMim: z.boolean(),
  texto: z.string(),
  tipo: z.string(),
  clienteId: z.string().nullable(),
  enviadaEm: z.date(),
  lidaEm: z.date().nullable(),
  autor: z.object({ nome: z.string() }).nullable().optional(),
});
const conversaSchema = z.object({
  telefone: z.string(),
  nome: z.string().nullable(),
  cliente: z.object({ id: z.string(), nome: z.string() }).nullable(),
  ultimaMensagem: z.object({ texto: z.string(), deMim: z.boolean(), enviadaEm: z.date() }),
  naoLidas: z.number().int(),
});

/** Conversas do WhatsApp da empresa no painel (Atendimento → WhatsApp). */
export const whatsappRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = whatsappService(app);
  const atendimento = app.requirePermission('suporte.atender');

  app.get(
    '/situacao',
    {
      preHandler: atendimento,
      schema: { tags, summary: 'O número da empresa está conectado e as mensagens chegam em tempo real?', security, response: { 200: z.object({ estado: z.enum(['conectado', 'conectando', 'desconectado', 'sem_instancia', 'sem_integracao']), tempoReal: z.boolean() }) } },
    },
    async (req) => service.situacao(requestContext(req).tenantId),
  );

  app.get(
    '/conversas',
    { preHandler: atendimento, schema: { tags, summary: 'Conversas do WhatsApp da empresa (última mensagem e não lidas)', security, querystring: z.object({ busca: z.string().max(80).optional() }), response: { 200: z.array(conversaSchema) } } },
    async (req) => service.conversas(requestContext(req).tenantId, req.query.busca),
  );

  app.get(
    '/conversas/:telefone/mensagens',
    { preHandler: atendimento, schema: { tags, summary: 'Mensagens de uma conversa (marca as recebidas como lidas)', security, params: telefoneParam, response: { 200: z.array(mensagemSchema) } } },
    async (req) => service.mensagens(requestContext(req).tenantId, req.params.telefone),
  );

  app.post(
    '/conversas/:telefone/mensagens',
    {
      preHandler: atendimento,
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Responder pelo WhatsApp da empresa',
        security,
        params: telefoneParam,
        body: z.object({ texto: z.string().trim().min(1, 'Escreva a mensagem').max(4000) }),
        response: { 201: mensagemSchema.omit({ autor: true }), ...erros, 502: erros[400] },
      },
    },
    async (req, reply) => {
      const ctx = requestContext(req);
      return reply.status(201).send(await service.enviar(ctx.tenantId, req.params.telefone, req.body.texto, ctx.userId));
    },
  );
};

/**
 * Eventos da Evolution (mensagens recebidas/enviadas e conexão). A Evolution manda o cabeçalho
 * `x-mobloc-whatsapp` com a assinatura da empresa, configurado pela API ao conectar o número.
 */
export const webhookWhatsappRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = whatsappService(app);
  app.post(
    '/whatsapp/:tenantId',
    {
      config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
      schema: {
        tags: ['Webhooks'],
        summary: 'Eventos da Evolution API (WhatsApp): mensagens e conexão',
        params: z.object({ tenantId: z.string().min(1).max(40) }),
        body: z.unknown(),
        response: { 200: z.object({ status: z.enum(['MENSAGEM', 'CONEXAO', 'IGNORADO']) }), ...erros },
      },
    },
    async (req, reply) => {
      const assinatura = req.headers[service.cabecalho];
      if (!service.assinaturaValida(req.params.tenantId, typeof assinatura === 'string' ? assinatura : undefined)) {
        return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Assinatura do webhook inválida' } });
      }
      return { status: await service.processarWebhook(req.params.tenantId, req.body) };
    },
  );
};
