import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  errorResponseSchema,
  idParamSchema,
  locacaoCreateSchema,
  locacaoListQuerySchema,
  locacaoListResponseSchema,
  locacaoRenovarSchema,
  locacaoResponseSchema,
  Role,
  ROLES_INTERNOS,
} from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { LocacaoService } from './service';

const erros = {
  400: errorResponseSchema,
  401: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
  422: errorResponseSchema,
};
const security = [{ bearerAuth: [] }];

export const locacaoRoutes: FastifyPluginAsyncZod = async (app) => {
  const operar = app.requireRole(Role.ADMIN, Role.OPERACAO, Role.ATENDIMENTO);
  // O cliente (app) também lê, mas apenas as próprias locações.
  const ler = app.requireRole(...ROLES_INTERNOS, Role.CLIENTE);

  const svc = (req: Parameters<typeof requestContext>[0]) => {
    const ctx = requestContext(req);
    return { ctx, service: new LocacaoService(ctx.db, ctx.tenantId) };
  };

  app.post(
    '/',
    {
      preHandler: operar,
      schema: {
        tags: ['Locações'],
        summary: 'Abrir locação (contrato)',
        description:
          'Valida cliente ativo, moto DISPONIVEL e rastreador vinculado/online; calcula `dataFim` pelo plano; cria a locação ' +
          '`PENDENTE_ASSINATURA` + 1º pagamento `PENDENTE`; moto vai para `RESERVADA`. Tudo em uma transação.',
        security,
        body: locacaoCreateSchema,
        response: { 201: locacaoResponseSchema, ...erros },
      },
    },
    async (req, reply) => {
      const { ctx, service } = svc(req);
      return reply.status(201).send(await service.abrir(req.body, ctx.audit));
    },
  );

  app.get(
    '/',
    {
      preHandler: ler,
      schema: {
        tags: ['Locações'],
        summary: 'Listar locações',
        security,
        querystring: locacaoListQuerySchema,
        response: { 200: locacaoListResponseSchema, ...erros },
      },
    },
    async (req) => {
      const { ctx, service } = svc(req);
      const query = ctx.role === Role.CLIENTE ? { ...req.query, clienteId: ctx.userId } : req.query;
      return service.listar(query);
    },
  );

  app.get(
    '/:id',
    {
      preHandler: ler,
      schema: {
        tags: ['Locações'],
        summary: 'Detalhar locação',
        security,
        params: idParamSchema,
        response: { 200: locacaoResponseSchema, ...erros },
      },
    },
    async (req) => {
      const { ctx, service } = svc(req);
      return service.obter(req.params.id, ctx.role === Role.CLIENTE ? ctx.userId : undefined);
    },
  );

  app.post(
    '/:id/renovar',
    {
      preHandler: operar,
      schema: {
        tags: ['Locações'],
        summary: 'Renovar locação',
        description: 'Cria nova locação encadeada (`locacaoOrigemId`) e novo pagamento.',
        security,
        params: idParamSchema,
        body: locacaoRenovarSchema,
        response: { 201: locacaoResponseSchema, ...erros },
      },
    },
    async (req, reply) => {
      const { ctx, service } = svc(req);
      return reply.status(201).send(await service.renovar(req.params.id, req.body, ctx.audit));
    },
  );
};
