import type { FastifyPluginAsync } from 'fastify';
import { UnauthorizedError } from '@/lib/errors';
import { criarContratoService } from './factory';

/**
 * Webhook do provedor de assinatura (Clicksign).
 * Cadastre na Clicksign (Configurações → Webhooks) a URL `https://<api>/api/v1/webhooks/assinaturas`
 * com os eventos sign, auto_close, close, document_closed, refusal, cancel e deadline.
 * A autenticidade é validada por HMAC-SHA256 do corpo bruto (CLICKSIGN_WEBHOOK_SECRET).
 */
export const webhookAssinaturaRoutes: FastifyPluginAsync = async (app) => {
  const service = criarContratoService(app);

  // Neste escopo guardamos o corpo bruto (o HMAC é calculado sobre os bytes recebidos).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    (req as unknown as { rawBody: string }).rawBody = body as string;
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.post(
    '/assinaturas',
    {
      config: { rateLimit: { max: 1000, timeWindow: '1 minute' } },
      schema: {
        tags: ['Webhooks'],
        summary: 'Eventos do provedor de assinatura (Clicksign: sign, auto_close, refusal, cancel, deadline...)',
        description: 'Validado por HMAC-SHA256 (header Content-Hmac). Idempotente. Ao finalizar, baixa o PDF assinado e avança a locação.',
      },
    },
    async (req) => {
      const raw = (req as unknown as { rawBody?: string }).rawBody ?? '';
      // Confere o HMAC com o segredo do .env ou de qualquer empresa com Clicksign configurada no painel.
      const provider = await app.integracoes.assinaturaDoWebhook(raw, req.headers);
      if (!provider) {
        if (!app.signature && !(await app.integracoes.service.ativasDeTodos('clicksign')).length) return { resultado: 'ASSINATURA_INTERNA' };
        throw new UnauthorizedError('Webhook não autenticado', 'INVALID_WEBHOOK_HMAC');
      }
      const evento = provider.normalizarWebhook(req.body, raw);
      if (!evento) return { resultado: 'IGNORADO' };
      return { resultado: await service.processarWebhook(evento) };
    },
  );
};
