import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { NotFoundError } from '@/lib/errors';
import { AtualizacoesAppService, respostaMultipart } from './service';

/**
 * Atualização automática do app (protocolo Expo Updates v1). Público: o app consulta ao abrir.
 * Nada de dados pessoais — só o código do app publicado pelo workflow `app-update.yml`.
 */
export const appUpdateRoutes: FastifyPluginAsyncZod<{ fetchFn?: typeof fetch }> = async (app, opts) => {
  const servico = new AtualizacoesAppService(app.env.APP_UPDATES_REPO, opts.fetchFn);
  const base = `${app.env.PUBLIC_API_URL.replace(/\/$/, '')}/api/v1/app-updates/assets`;

  app.get(
    '/manifest',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: {
        tags: ['App'],
        summary: 'Manifesto da atualização mais recente do app (Expo Updates)',
        headers: z.object({
          'expo-platform': z.enum(['android', 'ios']).optional(),
          'expo-runtime-version': z.string().max(64).optional(),
        }).passthrough(),
        querystring: z.object({ platform: z.enum(['android', 'ios']).optional(), 'runtime-version': z.string().max(64).optional() }),
      },
    },
    async (req, reply) => {
      const platform = req.headers['expo-platform'] ?? req.query.platform;
      const runtime = req.headers['expo-runtime-version'] ?? req.query['runtime-version'];
      reply.header('expo-protocol-version', '1').header('expo-sfv-version', '0').header('cache-control', 'private, max-age=0');
      if (!platform || !runtime) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Informe a plataforma e a versão do app.' } });
      const achado = await servico.maisRecente(platform, runtime);
      if (!achado) return reply.code(204).send();
      const { boundary, corpo } = respostaMultipart(servico.manifesto(achado.release, achado.update, base));
      return reply.type(`multipart/mixed; boundary=${boundary}`).send(corpo);
    },
  );

  app.get(
    '/assets/:releaseId/:nome',
    {
      config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
      schema: {
        tags: ['App'],
        summary: 'Arquivo de uma atualização do app',
        params: z.object({ releaseId: z.coerce.number().int().positive(), nome: z.string().regex(/^[\w.-]+$/) }),
      },
    },
    async (req, reply) => {
      const arq = await servico.arquivo(req.params.releaseId, req.params.nome);
      if (!arq) throw new NotFoundError('Arquivo da atualização');
      return reply.type(arq.contentType).header('cache-control', 'public, max-age=31536000, immutable').send(arq.corpo);
    },
  );
};
