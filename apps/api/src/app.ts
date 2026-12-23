import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Env } from '@/config/env';
import { createPrismaClient } from '@/lib/prisma';
import { createRedis } from '@/lib/redis';
import type { EventBus } from '@/lib/events';
import { createTrackerService, type TrackerService } from '@/integrations/tracker';
import { createPaymentGateway, type PaymentGateway } from '@/integrations/payment';
import { createStorageService, type StorageService } from '@/integrations/storage';
import { createSignatureProvider, type SignatureProvider } from '@/integrations/signature';
import type { NotificationTransports } from '@/integrations/notification';
import contextPlugin from '@/plugins/context';
import errorHandlerPlugin from '@/plugins/error-handler';
import authPlugin from '@/plugins/auth';
import swaggerPlugin from '@/plugins/swagger';
import realtimePlugin from '@/plugins/realtime';
import metricsPlugin from '@/plugins/metrics';
import { authRoutes } from '@/modules/auth/routes';
import { permissaoRoutes } from '@/modules/permissoes/routes';
import { integracaoRoutes } from '@/modules/integracoes/routes';
import { maquininhaRoutes, webhookMaquininhaRoutes } from '@/modules/maquininha/routes';
import { webhookWhatsappRoutes, whatsappRoutes } from '@/modules/whatsapp/routes';
import { usuarioRoutes } from '@/modules/usuarios/routes';
import { clienteRoutes } from '@/modules/clientes/routes';
import { meRoutes } from '@/modules/me/routes';
import { planoRoutes } from '@/modules/planos/routes';
import { convenioRoutes, meConvenioRoutes } from '@/modules/convenios/routes';
import { motoRoutes } from '@/modules/motos/routes';
import { locacaoRoutes, meLocacaoRoutes } from '@/modules/locacoes/routes';
import { pagamentoRoutes, mePagamentoRoutes, webhookCartaoOnlineRoutes, webhookPagamentoRoutes } from '@/modules/pagamentos/routes';
import { contratoRoutes, meContratoRoutes } from '@/modules/contratos/routes';
import { reservaRoutes, meReservaRoutes } from '@/modules/reservas/routes';
import { vistoriaRoutes } from '@/modules/vistorias/routes';
import { uploadRoutes } from '@/modules/uploads/routes';
import { geofenceRoutes } from '@/modules/geofences/routes';
import { alertaRoutes } from '@/modules/alertas/routes';
import { rastreamentoRoutes } from '@/modules/rastreamento/routes';
import { manutencaoRoutes } from '@/modules/manutencoes/routes';
import { sinistroRoutes } from '@/modules/sinistros/routes';
import { pontoRoutes } from '@/modules/pontos/routes';
import { suporteRoutes, meSuporteRoutes } from '@/modules/suporte/routes';
import { dashboardRoutes } from '@/modules/dashboard/routes';
import { relatorioRoutes } from '@/modules/relatorios/routes';
import { adminRoutes } from '@/modules/admin/routes';
import { webhookRoutes } from '@/modules/webhooks/routes';
import { webhookAssinaturaRoutes } from '@/modules/contratos/webhook';
import { healthRoutes } from '@/modules/health/routes';
import { arquivoRoutes } from '@/modules/arquivos/routes';
import { checkinRoutes } from '@/modules/checkin/routes';
import { publicRoutes } from '@/modules/public/routes';

export interface BuildAppOptions {
  env: Env;
  prisma?: PrismaClient;
  redis?: Redis;
  tracker?: TrackerService;
  payment?: PaymentGateway;
  storage?: StorageService;
  /** `null` força assinatura interna; omitido = conforme env. */
  signature?: SignatureProvider | null;
  events?: EventBus;
  notificationTransports?: NotificationTransports;
  /** Testes: fetch falso para os adaptadores montados a partir do painel. */
  integracoesFetch?: typeof fetch;
  logger?: boolean;
  /** Socket.IO (desligado nos testes de rota). */
  realtime?: boolean;
}

/** Troca o valor de parâmetros sensíveis da query string por `[oculto]` (logs). */
export function ocultarSegredosDaUrl(url: string): string {
  return url.replace(/([?&](?:token|secret|signature|sig)=)[^&#]*/gi, '$1[oculto]');
}

export async function buildApp(opts: BuildAppOptions): Promise<FastifyInstance> {
  const { env } = opts;
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: ['req.headers.authorization', 'req.headers["x-tracker-secret"]'],
            // O Traccar envia o segredo do webhook em `?token=`: nunca gravar a URL com ele.
            serializers: {
              req: (req: { method: string; url: string; hostname?: string; ip?: string; id?: string }) => ({
                id: req.id,
                method: req.method,
                url: ocultarSegredosDaUrl(req.url),
                hostname: req.hostname,
                remoteAddress: req.ip,
              }),
            },
            ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss' } } } : {}),
          },
    trustProxy: true,
    bodyLimit: 12 * 1024 * 1024,
    // Correlação de logs: aceita o x-request-id do proxy/load balancer.
    requestIdHeader: 'x-request-id',
    genReqId: () => crypto.randomUUID(),
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const prisma = opts.prisma ?? createPrismaClient(env.DATABASE_URL);
  const redis = opts.redis ?? createRedis(env.REDIS_URL);
  const tracker = opts.tracker ?? createTrackerService(env);
  const payment = opts.payment ?? createPaymentGateway(env);
  const storage = opts.storage ?? createStorageService(env);
  const signature = opts.signature !== undefined ? opts.signature : createSignatureProvider(env);

  await app.register(contextPlugin, { env, prisma, redis, tracker, payment, storage, signature, events: opts.events, notificationTransports: opts.notificationTransports, integracoesFetch: opts.integracoesFetch });
  await app.register(errorHandlerPlugin);
  // Cabeçalhos de segurança (CSP desligada: a API só serve JSON e o Swagger UI usa scripts inline).
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, { origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: true });
  if (!env.RATE_LIMIT_DISABLED) await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
  // Em produção o Swagger pode ser desligado (DOCS_ENABLED=false).
  if (env.DOCS_ENABLED) await app.register(swaggerPlugin);
  await app.register(authPlugin);
  await app.register(metricsPlugin);
  if (opts.realtime !== false) await app.register(realtimePlugin);

  await app.register(healthRoutes);
  await app.register(
    async (v1) => {
      await v1.register(publicRoutes, { prefix: '/public' });
      await v1.register(arquivoRoutes, { prefix: '/arquivos' });
      await v1.register(authRoutes, { prefix: '/auth' });
      await v1.register(meRoutes, { prefix: '/me' });
      await v1.register(mePagamentoRoutes, { prefix: '/me' });
      await v1.register(meContratoRoutes, { prefix: '/me' });
      await v1.register(meReservaRoutes, { prefix: '/me' });
      await v1.register(meSuporteRoutes, { prefix: '/me' });
      await v1.register(meLocacaoRoutes, { prefix: '/me' });
      await v1.register(meConvenioRoutes, { prefix: '/me' });
      await v1.register(usuarioRoutes, { prefix: '/usuarios' });
      await v1.register(clienteRoutes, { prefix: '/clientes' });
      await v1.register(planoRoutes, { prefix: '/planos' });
      await v1.register(convenioRoutes, { prefix: '/convenios' });
      await v1.register(motoRoutes, { prefix: '/motos' });
      await v1.register(locacaoRoutes, { prefix: '/locacoes' });
      await v1.register(pagamentoRoutes, { prefix: '/pagamentos' });
      await v1.register(maquininhaRoutes, { prefix: '/maquininha' });
      await v1.register(whatsappRoutes, { prefix: '/whatsapp' });
      await v1.register(contratoRoutes, { prefix: '/contratos' });
      await v1.register(reservaRoutes, { prefix: '/reservas' });
      await v1.register(vistoriaRoutes, { prefix: '/vistorias' });
      await v1.register(uploadRoutes, { prefix: '/uploads' });
      await v1.register(geofenceRoutes, { prefix: '/geofences' });
      await v1.register(alertaRoutes, { prefix: '/alertas' });
      await v1.register(rastreamentoRoutes, { prefix: '/rastreamento' });
      await v1.register(manutencaoRoutes, { prefix: '/manutencoes' });
      await v1.register(sinistroRoutes, { prefix: '/sinistros' });
      await v1.register(pontoRoutes, { prefix: '/pontos' });
      await v1.register(suporteRoutes, { prefix: '/atendimento' });
      await v1.register(dashboardRoutes, { prefix: '/dashboard' });
      await v1.register(relatorioRoutes, { prefix: '/relatorios' });
      await v1.register(adminRoutes, { prefix: '/admin' });
      await v1.register(permissaoRoutes, { prefix: '/admin/permissoes' });
      await v1.register(integracaoRoutes, { prefix: '/admin/integracoes' });
      await v1.register(webhookRoutes, { prefix: '/webhooks' });
      await v1.register(webhookPagamentoRoutes, { prefix: '/webhooks' });
      await v1.register(webhookCartaoOnlineRoutes, { prefix: '/webhooks' });
      await v1.register(webhookMaquininhaRoutes, { prefix: '/webhooks' });
      await v1.register(webhookWhatsappRoutes, { prefix: '/webhooks' });
      await v1.register(webhookAssinaturaRoutes, { prefix: '/webhooks' });
      await v1.register(checkinRoutes);
    },
    { prefix: '/api/v1' },
  );

  app.addHook('onClose', async () => {
    if (!opts.prisma) await prisma.$disconnect();
    if (!opts.redis && redis.status !== 'end') redis.disconnect();
  });

  return app;
}
