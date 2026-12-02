import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  comandoResponseSchema,
  errorResponseSchema,
  idParamSchema,
  motoBloqueioSchema,
  motoCreateSchema,
  motoListQuerySchema,
  motoListResponseSchema,
  motoResponseSchema,
  motoStatusUpdateSchema,
  motoUpdateSchema,
  Role,
  ROLES_INTERNOS,
  telemetriaResponseSchema,
  vinSchema,
} from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { MotoService } from './service';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';

const erros = { 400: errorResponseSchema, 401: errorResponseSchema, 403: errorResponseSchema, 404: errorResponseSchema };
const security = [{ bearerAuth: [] }];

export const motoRoutes: FastifyPluginAsyncZod = async (app) => {
  const leitura = app.requireRole(...ROLES_INTERNOS);
  const escrita = app.requireRole(Role.ADMIN, Role.OPERACAO);
  const comando = app.requireRole(Role.ADMIN, Role.OPERACAO, Role.FINANCEIRO);

  const bloqueio = new BloqueioService(app.prisma, app.tracker, app.log, {
    blockMaxSpeedKmh: app.env.BLOCK_MAX_SPEED_KMH,
    notifier: app.notifier,
    events: app.events,
  });

  const service = (req: Parameters<typeof requestContext>[0]) => {
    const ctx = requestContext(req);
    return {
      ctx,
      svc: new MotoService(ctx.db, ctx.tenantId, app.tracker, req.log, { blockMaxSpeedKmh: app.env.BLOCK_MAX_SPEED_KMH }, bloqueio),
    };
  };

  app.post(
    '/',
    {
      preHandler: escrita,
      schema: {
        tags: ['Motos'],
        summary: 'Cadastrar moto (mesmos campos do Traccar)',
        description:
          'Obrigatórios, como no Traccar: Nome, Identificador (IMEI/serial = uniqueId do device), CPF/CNPJ do pagador e Chassi (VIN, 17 caracteres, sem I/O/Q). ' +
          'Nº Nota e os demais campos são opcionais. Valida a unicidade de chassi, motor e identificador e tenta resolver o `trackerDeviceId` no rastreador sem impedir o cadastro se falhar.',
        security,
        body: motoCreateSchema,
        response: { 201: motoResponseSchema, 409: errorResponseSchema, ...erros },
      },
    },
    async (req, reply) => {
      const { ctx, svc } = service(req);
      return reply.status(201).send(await svc.criar(req.body, ctx.audit));
    },
  );

  app.get(
    '/',
    {
      preHandler: leitura,
      schema: {
        tags: ['Motos'],
        summary: 'Listar motos (filtros + paginação)',
        security,
        querystring: motoListQuerySchema,
        response: { 200: motoListResponseSchema, ...erros },
      },
    },
    async (req) => service(req).svc.listar(req.query),
  );

  app.get(
    '/chassi/:chassi',
    {
      preHandler: leitura,
      schema: {
        tags: ['Motos'],
        summary: 'Buscar moto pelo chassi',
        security,
        params: z.object({ chassi: vinSchema }),
        response: { 200: motoResponseSchema, ...erros },
      },
    },
    async (req) => service(req).svc.obterPorChassi(req.params.chassi),
  );

  app.get(
    '/:id',
    {
      preHandler: leitura,
      schema: {
        tags: ['Motos'],
        summary: 'Detalhar moto',
        security,
        params: idParamSchema,
        response: { 200: motoResponseSchema, ...erros },
      },
    },
    async (req) => service(req).svc.obter(req.params.id),
  );

  app.patch(
    '/:id',
    {
      preHandler: escrita,
      schema: {
        tags: ['Motos'],
        summary: 'Atualizar dados da moto (chassi é imutável)',
        security,
        params: idParamSchema,
        body: motoUpdateSchema,
        response: { 200: motoResponseSchema, 409: errorResponseSchema, ...erros },
      },
    },
    async (req) => {
      const { ctx, svc } = service(req);
      return svc.atualizar(req.params.id, req.body, ctx.audit);
    },
  );

  app.patch(
    '/:id/status',
    {
      preHandler: escrita,
      schema: {
        tags: ['Motos'],
        summary: 'Alterar status (respeita a máquina de estados)',
        security,
        params: idParamSchema,
        body: motoStatusUpdateSchema,
        response: { 200: motoResponseSchema, 409: errorResponseSchema, 422: errorResponseSchema, ...erros },
      },
    },
    async (req) => {
      const { ctx, svc } = service(req);
      return svc.alterarStatus(req.params.id, req.body, ctx.audit);
    },
  );

  app.get(
    '/:id/telemetria',
    {
      preHandler: leitura,
      schema: {
        tags: ['Motos'],
        summary: 'Telemetria ao vivo via rastreador',
        security,
        params: idParamSchema,
        response: { 200: telemetriaResponseSchema, 422: errorResponseSchema, 502: errorResponseSchema, ...erros },
      },
    },
    async (req) => service(req).svc.telemetria(req.params.id),
  );

  app.post(
    '/:id/bloqueio',
    {
      preHandler: comando,
      schema: {
        tags: ['Motos'],
        summary: 'Bloquear / desbloquear a moto remotamente',
        description:
          'Trava de segurança: o bloqueio só é enviado com ignição desligada ou velocidade abaixo de `BLOCK_MAX_SPEED_KMH`. ' +
          'Se a moto estiver em movimento, responde 409 `BLOQUEIO_INSEGURO` e registra o comando como AGENDADO. ' +
          'Todo comando gera ComandoRastreador e AuditLog.',
        security,
        params: idParamSchema,
        body: motoBloqueioSchema,
        response: {
          200: z.object({ moto: motoResponseSchema, comando: comandoResponseSchema.nullable() }),
          409: errorResponseSchema,
          422: errorResponseSchema,
          ...erros,
        },
      },
    },
    async (req) => {
      const { ctx, svc } = service(req);
      return svc.bloquear(req.params.id, req.body, ctx.audit);
    },
  );
};
