import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { idParamSchema, lerQrCheckin, Role, textoQrCheckin } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { NotFoundError, ValidationError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { CheckinService, novoTokenCheckin } from './service';

const itemSchema = z.object({ item: z.enum(['CADASTRO', 'RESERVA', 'CONTRATO', 'PAGAMENTO', 'VISTORIA']), rotulo: z.string(), ok: z.boolean(), detalhe: z.string() });
const resultadoSchema = z.object({
  locacao: z.object({ id: z.string(), status: z.string(), dataInicio: z.date(), dataFim: z.date(), checkinEm: z.date().nullable() }),
  liberacao: z.enum(['ENVIADO', 'JA_NO_ESTADO', 'AGENDADO']),
});

/** Check-in pelo QR Code da moto: app do cliente, liberação manual pela equipe e etiqueta da moto. */
export const checkinRoutes: FastifyPluginAsyncZod = async (app) => {
  const bloqueio = new BloqueioService(app.prisma, (tenantId) => app.integracoes.tracker(tenantId), app.log, { blockMaxSpeedKmh: app.env.BLOCK_MAX_SPEED_KMH, notifier: app.notifier, events: app.events });
  const servico = new CheckinService(app.prisma, bloqueio, { events: app.events, notifier: app.notifier });
  const cliente = app.requireRole(Role.CLIENTE);

  app.get('/me/checkin', {
    preHandler: cliente,
    schema: {
      tags: ['App'], summary: 'Check-in: locação aguardando liberação e o que já foi conferido', security,
      response: { 200: z.object({ locacao: z.object({ id: z.string(), plano: z.string(), duracaoDias: z.number(), duracao: z.string(), moto: z.object({ id: z.string(), nome: z.string(), cor: z.string(), status: z.string(), ultimaComunicacaoEm: z.date().nullable(), pontoRetirada: z.object({ nome: z.string(), endereco: z.string().nullable() }).nullable() }) }).nullable(), itens: z.array(itemSchema), pronto: z.boolean(), quemLibera: z.enum(['EQUIPE', 'CLIENTE']) }) },
    },
  }, async (req) => {
    const { tenantId, userId } = requestContext(req);
    return servico.situacao(tenantId, userId);
  });

  app.post('/me/checkin', {
    preHandler: cliente,
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: {
      tags: ['App'], summary: 'Check-in: lê o QR da moto, confere tudo e libera a moto (o tempo começa a contar)', security,
      body: z.object({ qr: z.string().min(1).max(500), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() }),
      response: { 200: resultadoSchema },
    },
  }, async (req) => {
    const { tenantId, userId } = requestContext(req);
    const token = lerQrCheckin(req.body.qr);
    if (!token) throw new ValidationError('Esse QR Code não é de uma moto Mobloc.', undefined, 'QR_INVALIDO');
    const r = await servico.checkin({ tenantId, clienteId: userId, token, lat: req.body.lat, lng: req.body.lng, ip: req.ip });
    return { locacao: r.locacao, liberacao: r.liberacao as 'ENVIADO' | 'JA_NO_ESTADO' | 'AGENDADO' };
  });

  app.post('/locacoes/:id/liberar-qr', {
    preHandler: app.requirePermission('vistorias.liberar_moto'),
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: {
      tags: ['Vistorias'],
      summary: 'Liberar a moto na entrega lendo o QR Code dela (só usuário autorizado). Exige contrato assinado, pagamento e vistoria de entrega',
      security,
      params: idParamSchema,
      body: z.object({ qr: z.string().min(1).max(500) }),
      response: { 200: resultadoSchema },
    },
  }, async (req) => {
    const { tenantId, userId } = requestContext(req);
    const token = lerQrCheckin(req.body.qr);
    if (!token) throw new ValidationError('Esse QR Code não é de uma moto Mobloc.', undefined, 'QR_INVALIDO');
    const r = await servico.liberarPorQr({ tenantId, locacaoId: req.params.id, token, usuarioId: userId, ip: req.ip });
    return { locacao: r.locacao, liberacao: r.liberacao as 'ENVIADO' | 'JA_NO_ESTADO' | 'AGENDADO' };
  });

  app.post('/locacoes/:id/checkin-manual', {
    preHandler: app.requirePermission('motos.bloquear'),
    schema: { tags: ['Locações'], summary: 'Liberar a moto sem QR (check-in feito pela equipe)', security, params: idParamSchema, response: { 200: resultadoSchema } },
  }, async (req) => {
    const { tenantId, userId } = requestContext(req);
    const r = await servico.liberarPelaEquipe({ tenantId, locacaoId: req.params.id, usuarioId: userId, ip: req.ip });
    return { locacao: r.locacao, liberacao: r.liberacao as 'ENVIADO' | 'JA_NO_ESTADO' | 'AGENDADO' };
  });

  const qrSchema = z.object({ token: z.string().nullable(), texto: z.string().nullable() });
  app.get('/motos/:id/checkin-qr', {
    preHandler: app.requirePermission('motos.ver'),
    schema: { tags: ['Frota'], summary: 'QR Code de check-in da moto (etiqueta)', security, params: idParamSchema, response: { 200: qrSchema } },
  }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const moto = await db.moto.findFirst({ where: { id: req.params.id, tenantId, deletedAt: null }, select: { checkinToken: true } });
    if (!moto) throw new NotFoundError('Moto');
    return { token: moto.checkinToken, texto: moto.checkinToken ? textoQrCheckin(moto.checkinToken, app.env.APP_URL) : null };
  });

  app.post('/motos/:id/checkin-qr', {
    preHandler: app.requirePermission('motos.gerenciar'),
    schema: { tags: ['Frota'], summary: 'Gerar (ou trocar) o QR Code de check-in — a etiqueta antiga deixa de valer', security, params: idParamSchema, response: { 200: qrSchema } },
  }, async (req) => {
    const ctx = requestContext(req);
    const moto = await ctx.db.moto.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, deletedAt: null }, select: { id: true, checkinToken: true } });
    if (!moto) throw new NotFoundError('Moto');
    const token = novoTokenCheckin();
    await ctx.db.$transaction(async (tx) => {
      await tx.moto.update({ where: { id: moto.id, tenantId: ctx.tenantId }, data: { checkinToken: token } });
      await registrarAuditoria(tx, ctx.audit, { acao: moto.checkinToken ? 'MOTO_QR_CHECKIN_TROCADO' : 'MOTO_QR_CHECKIN_GERADO', entidade: 'Moto', entidadeId: moto.id });
    });
    return { token, texto: textoQrCheckin(token, app.env.APP_URL) };
  });
};
