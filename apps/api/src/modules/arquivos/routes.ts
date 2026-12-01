import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { LocalStorageService } from '@/integrations/storage';
import { ForbiddenError, NotFoundError } from '@/lib/errors';

/** Download de arquivos do armazenamento local por link assinado (STORAGE_PROVIDER=local). */
export const arquivoRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/',
    {
      schema: {
        tags: ['Arquivos'],
        summary: 'Baixa um arquivo por link assinado (armazenamento local)',
        querystring: z.object({ key: z.string().min(1), exp: z.coerce.number().int(), sig: z.string().regex(/^[0-9a-f]{64}$/) }),
      },
    },
    async (req, reply) => {
      const storage = app.storage;
      if (!(storage instanceof LocalStorageService)) throw new NotFoundError('Arquivo');
      const { key, exp, sig } = req.query;
      if (!storage.verificar(key, exp, sig)) throw new ForbiddenError('Link expirado ou inválido', 'LINK_INVALIDO');
      let body: Buffer;
      try {
        body = await storage.get(key);
      } catch {
        throw new NotFoundError('Arquivo');
      }
      return reply
        .header('content-type', await storage.contentType(key))
        .header('cache-control', 'private, max-age=300')
        .header('x-content-type-options', 'nosniff')
        .send(body);
    },
  );
};
