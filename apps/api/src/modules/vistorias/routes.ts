import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { CHECKLIST_PADRAO, exclusaoLoteSchema, FOTOS_OBRIGATORIAS, idParamSchema, resultadoExclusaoLoteSchema, vistoriaCreateSchema, vistoriaListQuerySchema } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { lerConfiguracoesTenant } from '@mobloc/shared';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { MOTIVO_BLOQUEIO_CHECKIN } from '@/modules/checkin/service';
import { VistoriaService } from './service';
import { excluirEmLote } from '@/lib/lote';
import { BusinessRuleError, NotFoundError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';

export const vistoriaRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Vistorias'];
  const vistoriar = app.requirePermission('vistorias.realizar');
  const ler = app.requirePermission('vistorias.ver');
  const bloqueio = new BloqueioService(app.prisma, (tenantId) => app.integracoes.tracker(tenantId), app.log, { blockMaxSpeedKmh: app.env.BLOCK_MAX_SPEED_KMH, notifier: app.notifier, events: app.events });

  app.get('/checklist-padrao', { preHandler: ler, schema: { tags, summary: 'Checklist e fotos obrigatórias', security } }, async () => ({ checklist: CHECKLIST_PADRAO, fotosObrigatorias: FOTOS_OBRIGATORIAS }));

  app.get('/', { preHandler: ler, schema: { tags, summary: 'Listar vistorias', security, querystring: vistoriaListQuerySchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const where = { tenantId, deletedAt: null, ...(req.query.motoId ? { motoId: req.query.motoId } : {}), ...(req.query.locacaoId ? { locacaoId: req.query.locacaoId } : {}), ...(req.query.tipo ? { tipo: req.query.tipo } : {}) };
    const [data, total] = await Promise.all([
      db.vistoria.findMany({ where, include: { moto: { select: { nome: true, cor: true, chassi: true, modelo: true } }, vistoriador: { select: { nome: true } }, _count: { select: { avarias: true, fotos: true } } }, orderBy: { realizadaEm: 'desc' }, ...toSkipTake(req.query) }),
      db.vistoria.count({ where }),
    ]);
    return { data, meta: buildMeta(req.query, total) };
  });

  app.post('/', { preHandler: vistoriar, schema: { tags, summary: 'Registrar vistoria de ENTREGA ou DEVOLUÇÃO (chassi conferido + fotos + checklist + assinatura)', security, body: vistoriaCreateSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    const tenant = await app.prisma.tenant.findUnique({ where: { id: ctx.tenantId }, select: { configuracoes: true } });
    const cfg = lerConfiguracoesTenant(tenant?.configuracoes);
    const r = await new VistoriaService(ctx.db, ctx.tenantId, app.storage).registrar(req.body, ctx.userId, ctx.audit, { checkin: cfg.checkinQrCode });
    // Moto fica bloqueada até o check-in (a trava de segurança vale: em movimento, o bloqueio é agendado).
    const bloqueioCheckin = r.aguardandoCheckin
      ? (await bloqueio.executar({ tenantId: ctx.tenantId, motoId: r.vistoria.motoId, bloquear: true, motivo: `${MOTIVO_BLOQUEIO_CHECKIN} (locação ${r.vistoria.locacaoId})`, origem: 'SISTEMA', usuarioId: ctx.userId, ip: req.ip })).resultado
      : null;
    return reply.status(201).send({ ...r, bloqueioCheckin });
  });

  app.get('/locacao/:id/comparacao', { preHandler: ler, schema: { tags, summary: 'Comparar entrega × devolução (fotos, checklist, km)', security, params: idParamSchema } }, async (req) => {
    const ctx = requestContext(req);
    return new VistoriaService(ctx.db, ctx.tenantId, app.storage).comparar(req.params.id);
  });

  app.get('/avarias', { preHandler: ler, schema: { tags, summary: 'Avarias registradas', security, querystring: z.object({ locacaoId: z.string().optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.avaria.findMany({ where: { tenantId, vistoria: { deletedAt: null }, ...(req.query.locacaoId ? { locacaoId: req.query.locacaoId } : {}) }, include: { pagamento: { select: { id: true, status: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  });

  app.post(
    '/excluir-lote',
    {
      preHandler: app.requirePermission('vistorias.excluir'),
      schema: {
        tags,
        summary: 'Excluir várias vistorias de uma vez',
        description: 'Só de locação encerrada, cancelada ou excluída: com a moto na rua ou esperando liberação, a vistoria é a prova da entrega e fica. Avarias cobradas continuam no financeiro. Até 100 por vez. Auditado.',
        security,
        body: exclusaoLoteSchema,
        response: { 200: resultadoExclusaoLoteSchema },
      },
    },
    async (req) => {
      const ctx = requestContext(req);
      return excluirEmLote(req.body.ids, async (id) => {
        const v = await ctx.db.vistoria.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null }, select: { tipo: true, locacao: { select: { status: true, deletedAt: true } } } });
        if (!v) throw new NotFoundError('Vistoria');
        const finalizada = v.locacao.deletedAt || v.locacao.status === 'ENCERRADA' || v.locacao.status === 'CANCELADA';
        if (!finalizada) {
          throw new BusinessRuleError('A locação desta vistoria ainda está em andamento: a vistoria é a prova da entrega da moto. Encerre ou cancele a locação antes.', 'VISTORIA_EM_USO');
        }
        await ctx.db.$transaction(async (tx) => {
          await tx.vistoria.update({ where: { id, tenantId: ctx.tenantId }, data: { deletedAt: new Date() } });
          await registrarAuditoria(tx, ctx.audit, { acao: 'VISTORIA_EXCLUIDA', entidade: 'Vistoria', entidadeId: id, antes: { tipo: v.tipo, statusLocacao: v.locacao.status }, depois: { motivo: req.body.motivo } });
        });
      });
    },
  );
};
