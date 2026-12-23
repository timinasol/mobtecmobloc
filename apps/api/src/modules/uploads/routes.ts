import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { Role, ROLES_INTERNOS } from '@mobloc/shared';
import { ValidationError } from '@/lib/errors';
import { erros, security } from '@/lib/route-schemas';
import { gerarStorageKey, TIPOS_PERMITIDOS } from '@/lib/storage-keys';

const PASTAS = ['vistorias', 'motos', 'chamados', 'sinistros', 'chat', 'manutencoes', 'comprovantes'] as const;

/**
 * Upload genérico (multipart, campo `file`). Retorna a `storageKey` que depois é
 * referenciada em vistorias, chamados, sinistros etc. Documentos pessoais (KYC)
 * usam POST /me/documentos (criptografados).
 */
export const uploadRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/',
    {
      preHandler: app.requireRole(...ROLES_INTERNOS, Role.CLIENTE),
      schema: {
        tags: ['Uploads'],
        summary: 'Enviar arquivo (imagem/PDF, até 10 MB) — multipart com campo `file`',
        security,
        consumes: ['multipart/form-data'],
        querystring: z.object({ pasta: z.enum(PASTAS) }),
        response: { 201: z.object({ storageKey: z.string(), url: z.string(), tamanhoBytes: z.number().int(), contentType: z.string() }), ...erros },
      },
    },
    async (req, reply) => {
      // O cliente envia anexos de chamado/chat e o comprovante do PIX ("Já paguei" no app).
      if (req.user.role === 'CLIENTE' && !['chamados', 'chat', 'comprovantes'].includes(req.query.pasta)) {
        throw new ValidationError('Clientes só podem enviar arquivos para chamados, chat e comprovantes');
      }
      const file = await req.file();
      if (!file) throw new ValidationError('Envie o arquivo no campo `file`');
      if (!TIPOS_PERMITIDOS.includes(file.mimetype)) throw new ValidationError(`Tipo não permitido: ${file.mimetype}`, { permitidos: TIPOS_PERMITIDOS });
      const buffer = await file.toBuffer();
      const key = gerarStorageKey(req.user.tenantId, req.query.pasta, file.mimetype);
      const salvo = await app.storage.put(key, buffer, file.mimetype);
      return reply.status(201).send({ storageKey: key, url: await app.storage.signedUrl(key), tamanhoBytes: salvo.tamanhoBytes, contentType: file.mimetype });
    },
  );
};
