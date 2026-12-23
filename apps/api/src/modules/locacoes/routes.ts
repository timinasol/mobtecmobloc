import { criarContratoService } from '@/modules/contratos/factory';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponseSchema, idParamSchema, locacaoCreateSchema, locacaoListQuerySchema, locacaoListResponseSchema, locacaoRenovarSchema, locacaoResponseSchema, Role } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { LocacaoService } from './service';
import { encerrarLocacaoSchema, exclusaoLoteSchema, locacaoUpdateSchema, resultadoExclusaoLoteSchema, trocarMotoSchema } from '@mobloc/shared';
import { excluirEmLote } from '@/lib/lote';
import { z } from 'zod';
import { avisarLocacaoNova } from './avisos';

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
  const operar = app.requirePermission('locacoes.operar');
  // O cliente (app) também lê, mas apenas as próprias locações.
  // Quem faz vistoria precisa achar a locação da moto que está vistoriando.
  const ler = app.requirePermission(['locacoes.ver', 'vistorias.realizar'], { cliente: true });

  const contratos = criarContratoService(app);
  const svc = (req: Parameters<typeof requestContext>[0]) => {
    const ctx = requestContext(req);
    return { ctx, service: new LocacaoService(ctx.db, ctx.tenantId, { contratos, log: req.log }) };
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
      const loc = await service.abrir(req.body, ctx.audit);
      await avisarLocacaoNova(ctx, app, loc.id, req.user.nome);
      return reply.status(201).send(loc);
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
      preHandler: app.requirePermission('locacoes.renovar'),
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

  app.post(
    '/:id/cancelar',
    { preHandler: app.requirePermission('locacoes.cancelar'), schema: { tags: ['Locações'], summary: 'Cancelar locação não iniciada (libera moto, cancela cobranças)', security, params: idParamSchema, body: encerrarLocacaoSchema } },
    async (req) => {
      const { ctx, service } = svc(req);
      return service.cancelar(req.params.id, req.body.motivo, ctx.audit);
    },
  );

  app.patch(
    '/:id',
    {
      preHandler: app.requirePermission('locacoes.editar'),
      schema: {
        tags: ['Locações'],
        summary: 'Editar locação (datas, valor, caução, observações)',
        description:
          'Encerrada ou cancelada: só observações. Valor/caução ajustam a cobrança em aberto (recusa se já paga ou enviada ao cliente/maquininha). ' +
          'Vencida com devolução nova no futuro volta a `ATIVA`. Auditado.',
        security,
        params: idParamSchema,
        body: locacaoUpdateSchema,
        response: { 200: locacaoResponseSchema, ...erros },
      },
    },
    async (req) => {
      const { ctx, service } = svc(req);
      return service.editar(req.params.id, req.body, ctx.audit);
    },
  );

  app.delete(
    '/:id',
    {
      preHandler: app.requirePermission('locacoes.excluir'),
      schema: {
        tags: ['Locações'],
        summary: 'Excluir locação (soft delete)',
        description: 'Recusa com a moto na rua (ATIVA/VENCIDA) ou com renovações. Não iniciada é cancelada antes. Pagamentos recebidos ficam no financeiro. Auditado.',
        security,
        params: idParamSchema,
        body: encerrarLocacaoSchema,
        response: { 200: z.object({ ok: z.literal(true) }), ...erros },
      },
    },
    async (req) => {
      const { ctx, service } = svc(req);
      return service.excluir(req.params.id, req.body.motivo, ctx.audit);
    },
  );

  app.post(
    '/excluir-lote',
    {
      preHandler: app.requirePermission('locacoes.excluir'),
      schema: {
        tags: ['Locações'],
        summary: 'Excluir várias locações de uma vez',
        description: 'Cada uma segue as regras da exclusão individual; as recusadas voltam com o motivo. Até 100 por vez. Auditado.',
        security,
        body: exclusaoLoteSchema,
        response: { 200: resultadoExclusaoLoteSchema, ...erros },
      },
    },
    async (req) => {
      const { ctx, service } = svc(req);
      return excluirEmLote(req.body.ids, (id) => service.excluir(id, req.body.motivo, ctx.audit));
    },
  );

  app.post(
    '/:id/trocar-moto',
    { preHandler: app.requirePermission('locacoes.trocar_moto'), schema: { tags: ['Locações'], summary: 'Trocar a moto de uma locação ativa', security, params: idParamSchema, body: trocarMotoSchema } },
    async (req) => {
      const { ctx, service } = svc(req);
      return service.trocarMoto(req.params.id, req.body.novaMotoId, req.body.motivo, ctx.audit);
    },
  );
};

/** Renovação pelo app do cliente. */
export const meLocacaoRoutes: FastifyPluginAsyncZod = async (app) => {
  const contratos = criarContratoService(app);
  app.post(
    '/locacoes/:id/renovar',
    {
      preHandler: app.requireRole(Role.CLIENTE),
      schema: { tags: ['App do cliente'], summary: 'Renovar minha locação (gera aditivo + fatura)', security, params: idParamSchema, body: z.object({ planoId: z.string().optional(), metodoPagamento: z.enum(['PIX', 'CARTAO']).default('PIX') }) },
    },
    async (req, reply) => {
      const ctx = requestContext(req);
      const service = new LocacaoService(ctx.db, ctx.tenantId, { contratos, log: req.log });
      return reply.status(201).send(await service.renovar(req.params.id, req.body, ctx.audit, { clienteId: ctx.userId }));
    },
  );
};
