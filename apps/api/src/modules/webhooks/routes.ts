import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponseSchema } from '@mobloc/shared';
import { UnauthorizedError } from '@/lib/errors';
import { TelemetriaRepository } from './repository';
import { TelemetriaWebhookService } from './service';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { MonitorService } from '@/modules/geofences/monitor.service';

function segredoValido(recebido: string | undefined, esperado: string): boolean {
  if (!recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const webhookRoutes: FastifyPluginAsyncZod = async (app) => {
  const bloqueio = new BloqueioService(app.prisma, (tenantId) => app.integracoes.tracker(tenantId), app.log, { blockMaxSpeedKmh: app.env.BLOCK_MAX_SPEED_KMH, notifier: app.notifier, events: app.events });
  const monitor = new MonitorService(app.prisma, bloqueio, app.notifier, app.events, app.log);
  const service = new TelemetriaWebhookService(new TelemetriaRepository(app.prisma), app.tracker, app.log, { monitor, events: app.events });

  app.post(
    '/tracker',
    {
      // O Traccar envia todas as posições de um único IP; 3000/min derrubava o encaminhamento com 429.
      config: { rateLimit: { max: 20000, timeWindow: '1 minute' } },
      // ~100 req/s vindas do Traccar: sem isso são 2 linhas de log por posição.
      logLevel: 'warn',
      schema: {
        tags: ['Webhooks'],
        summary: 'Recebe posições/eventos encaminhados pelo Traccar',
        description:
          'Configure no `traccar.xml`: `forward.url` / `event.forward.url` = `https://<api>/api/v1/webhooks/tracker?token=<TRACKER_WEBHOOK_SECRET>` ' +
          '(ou envie o header `x-tracker-secret`). Idempotente por `imei + fixTime`.',
        security: [{ trackerSecret: [] }],
        headers: z.object({ 'x-tracker-secret': z.string().optional() }).passthrough(),
        querystring: z.object({ token: z.string().optional() }),
        body: z.unknown(),
        response: {
          200: z.object({
            recebidos: z.number().int(),
            processados: z.number().int(),
            duplicados: z.number().int(),
            ignorados: z.number().int(),
          }),
          401: errorResponseSchema,
        },
      },
    },
    async (req) => {
      const segredo = req.headers['x-tracker-secret'] ?? req.query.token;
      if (!segredoValido(segredo, app.env.TRACKER_WEBHOOK_SECRET)) {
        throw new UnauthorizedError('Segredo do webhook inválido', 'INVALID_WEBHOOK_SECRET');
      }
      return service.processar(req.body);
    },
  );
};
