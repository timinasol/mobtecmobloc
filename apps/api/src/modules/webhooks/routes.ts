import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponseSchema } from '@mobloc/shared';
import { UnauthorizedError } from '@/lib/errors';
import { TelemetriaRepository } from './repository';
import { TelemetriaWebhookService } from './service';

function segredoValido(recebido: string | undefined, esperado: string): boolean {
  if (!recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const webhookRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = new TelemetriaWebhookService(new TelemetriaRepository(app.prisma), app.tracker, app.log);

  app.post(
    '/tracker',
    {
      config: { rateLimit: { max: 3000, timeWindow: '1 minute' } },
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
