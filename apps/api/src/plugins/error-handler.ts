import fp from 'fastify-plugin';
import { Prisma } from '@prisma/client';
import { TransicaoInvalidaError, type ErrorResponse } from '@mobloc/shared';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import { DomainError } from '@/lib/errors';
import { TenantIsolationError } from '@/lib/prisma';
import { CircuitOpenError } from '@/integrations/tracker/http-resilience';
import { TrackerDeviceNotFoundError, TrackerUnavailableError } from '@/integrations/tracker';

type Mapped = { status: number; body: ErrorResponse };

function body(code: string, message: string, details?: unknown): ErrorResponse {
  return { error: { code, message, ...(details !== undefined ? { details } : {}) } };
}

function mapError(err: unknown): Mapped | null {
  if (err instanceof DomainError) return { status: err.statusCode, body: body(err.code, err.message, err.details) };
  if (err instanceof TransicaoInvalidaError) {
    return { status: 422, body: body('TRANSICAO_STATUS_INVALIDA', err.message, { de: err.de, para: err.para }) };
  }
  if (err instanceof ZodError) return { status: 400, body: body('VALIDATION_ERROR', 'Dados inválidos', err.issues) };
  if (err instanceof TrackerDeviceNotFoundError) {
    return { status: 404, body: body('RASTREADOR_NAO_ENCONTRADO', err.message, { imei: err.imei }) };
  }
  if (err instanceof TrackerUnavailableError || err instanceof CircuitOpenError) {
    return { status: 502, body: body('RASTREADOR_INDISPONIVEL', err.message) };
  }
  if (err instanceof TenantIsolationError) return { status: 403, body: body('TENANT_ISOLATION', err.message) };
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return { status: 409, body: body('CONFLICT', 'Registro duplicado', { campos: err.meta?.target }) };
    }
    if (err.code === 'P2025') return { status: 404, body: body('NOT_FOUND', 'Registro não encontrado') };
  }
  return null;
}

export default fp(
  async (app) => {
    app.setErrorHandler((err, req, reply) => {
      if (hasZodFastifySchemaValidationErrors(err)) {
        return reply.status(400).send(
          body('VALIDATION_ERROR', 'Dados de entrada inválidos', {
            em: err.validationContext,
            problemas: err.validation.map((v) => ({ campo: v.instancePath, mensagem: v.message, ...v.params })),
          }),
        );
      }
      if (isResponseSerializationError(err)) {
        req.log.error({ err, issues: err.cause.issues }, 'Resposta não bate com o schema');
        return reply.status(500).send(body('RESPONSE_SERIALIZATION_ERROR', 'Erro interno ao serializar a resposta'));
      }
      const mapped = mapError(err);
      if (mapped) {
        if (mapped.status >= 500) req.log.error({ err }, mapped.body.error.message);
        return reply.status(mapped.status).send(mapped.body);
      }
      // Erros do próprio Fastify (ex.: 415, 413, rate limit) trazem statusCode < 500.
      const status = typeof (err as { statusCode?: number }).statusCode === 'number' ? (err as { statusCode: number }).statusCode : 500;
      if (status < 500) {
        const code = (err as { code?: string }).code ?? 'BAD_REQUEST';
        return reply.status(status).send(body(code, (err as Error).message));
      }
      req.log.error({ err }, 'Erro não tratado');
      return reply.status(500).send(body('INTERNAL_ERROR', 'Erro interno do servidor'));
    });

    app.setNotFoundHandler((req, reply) =>
      reply.status(404).send(body('ROUTE_NOT_FOUND', `Rota ${req.method} ${req.url} não existe`)),
    );
  },
  { name: 'error-handler' },
);
