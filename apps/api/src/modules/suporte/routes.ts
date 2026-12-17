import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { chamadoCreateSchema, chamadoListQuerySchema, chamadoUpdateSchema, idParamSchema, lerConfiguracoesTenant, mensagemCreateSchema, Role } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { NotFoundError, ValidationError } from '@/lib/errors';
import { chaveDoTenant } from '@/lib/storage-keys';

/** SLA por categoria: acidente e roubo/furto são urgentes. */
const SLA_FATOR: Record<string, number> = { ACIDENTE: 0.25, ROUBO_FURTO: 0.25, PANE: 0.5, BATERIA: 1, PNEU: 1, OUTRO: 2 };

/** Chamados de suporte técnico + chat (REST). O tempo real vai pelo Socket.IO (src/plugins/realtime.ts). */
export const suporteRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Atendimento'];
  const atendimento = app.requirePermission('suporte.atender');

  app.get('/chamados', { preHandler: atendimento, schema: { tags, summary: 'Fila de chamados (ordenada por SLA)', security, querystring: chamadoListQuerySchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const where = { tenantId, ...(req.query.status ? { status: req.query.status } : {}), ...(req.query.categoria ? { categoria: req.query.categoria } : {}) };
    const [data, total] = await Promise.all([
      db.chamadoSuporte.findMany({ where, include: { cliente: { select: { id: true, nome: true, telefone: true } }, moto: { select: { nome: true, cor: true, chassi: true, modelo: true } }, atendente: { select: { nome: true } } }, orderBy: [{ status: 'asc' }, { slaAte: 'asc' }], ...toSkipTake(req.query) }),
      db.chamadoSuporte.count({ where }),
    ]);
    const agora = Date.now();
    return { data: data.map((c) => ({ ...c, slaEstourado: c.slaAte.getTime() < agora && (c.status === 'ABERTO' || c.status === 'EM_ATENDIMENTO') })), meta: buildMeta(req.query, total) };
  });

  app.patch('/chamados/:id', { preHandler: atendimento, schema: { tags, summary: 'Atribuir, responder ou resolver chamado', security, params: idParamSchema, body: chamadoUpdateSchema } }, async (req) => {
    const { db, tenantId, userId } = requestContext(req);
    const c = await db.chamadoSuporte.findFirst({ where: { id: req.params.id, tenantId } });
    if (!c) throw new NotFoundError('Chamado');
    const atualizado = await db.chamadoSuporte.update({
      where: { id: c.id, tenantId },
      data: { ...req.body, ...(req.body.status === 'EM_ATENDIMENTO' && !c.atendenteId && req.body.atendenteId === undefined ? { atendenteId: userId } : {}), ...(req.body.status === 'RESOLVIDO' ? { resolvidoEm: new Date() } : {}) },
    });
    app.events.emit('chamado.atualizado', { tenantId, chamadoId: c.id, clienteId: c.clienteId, status: atualizado.status });
    if (req.body.resposta || req.body.status) {
      await app.notifier.notificar({ tenantId, userId: c.clienteId, tipo: 'SUPORTE', titulo: `Chamado ${atualizado.status.toLowerCase().replace('_', ' ')}`, corpo: req.body.resposta ?? 'Seu chamado foi atualizado.', dados: { chamadoId: c.id } });
    }
    return atualizado;
  });

  // ─── Chat (atendentes) ───
  app.get('/conversas', { preHandler: atendimento, schema: { tags, summary: 'Caixa de conversas (última mensagem por cliente, não lidas)', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const ultimas = await db.mensagemChat.findMany({ where: { tenantId }, orderBy: { criadaEm: 'desc' }, distinct: ['clienteId'], take: 200, include: { cliente: { select: { id: true, nome: true } } } });
    const naoLidas = await db.mensagemChat.groupBy({ by: ['clienteId'], where: { tenantId, deAtendente: false, lidaEm: null }, _count: true });
    const mapa = new Map(naoLidas.map((n) => [n.clienteId, n._count]));
    return ultimas.map((m) => ({ cliente: m.cliente, ultimaMensagem: { texto: m.texto, criadaEm: m.criadaEm, deAtendente: m.deAtendente }, naoLidas: mapa.get(m.clienteId) ?? 0 }));
  });

  app.get('/conversas/:id/mensagens', { preHandler: atendimento, schema: { tags, summary: 'Mensagens de um cliente (marca como lidas)', security, params: idParamSchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    await db.mensagemChat.updateMany({ where: { tenantId, clienteId: req.params.id, deAtendente: false, lidaEm: null }, data: { lidaEm: new Date() } });
    return db.mensagemChat.findMany({ where: { tenantId, clienteId: req.params.id }, orderBy: { criadaEm: 'asc' }, take: 500, include: { autor: { select: { nome: true } } } });
  });

  app.post('/conversas/:id/mensagens', { preHandler: atendimento, schema: { tags, summary: 'Responder cliente no chat', security, params: idParamSchema, body: mensagemCreateSchema } }, async (req, reply) => {
    const { db, tenantId, userId } = requestContext(req);
    const cliente = await db.user.findFirst({ where: { id: req.params.id, tenantId, role: 'CLIENTE' } });
    if (!cliente) throw new NotFoundError('Cliente');
    const m = await enviarMensagem(app, tenantId, cliente.id, userId, true, req.body);
    await app.notifier.notificar({ tenantId, userId: cliente.id, tipo: 'CHAT', titulo: 'Nova mensagem da Mobloc', corpo: req.body.texto.slice(0, 120), canais: ['PUSH'] });
    return reply.status(201).send(m);
  });

  app.get('/respostas-rapidas', { preHandler: atendimento, schema: { tags, summary: 'Respostas rápidas sugeridas', security } }, async () => RESPOSTAS_RAPIDAS);
};

export const RESPOSTAS_RAPIDAS = [
  { atalho: '/ola', texto: 'Olá! Aqui é a central Mobloc. Como posso ajudar?' },
  { atalho: '/pix', texto: 'Você pode pagar pelo app em Pagamentos → PIX. O desbloqueio é automático após a confirmação.' },
  { atalho: '/bateria', texto: 'Para recarregar, use o carregador entregue com a moto em tomada 220 V por cerca de 6 horas.' },
  { atalho: '/socorro', texto: 'Estamos enviando apoio até a sua localização. Permaneça em local seguro.' },
];

async function enviarMensagem(app: Parameters<FastifyPluginAsyncZod>[0], tenantId: string, clienteId: string, autorId: string, deAtendente: boolean, body: { texto: string; anexoKey?: string }) {
  if (body.anexoKey && !chaveDoTenant(body.anexoKey, tenantId)) throw new ValidationError('Anexo inválido');
  const m = await app.prisma.mensagemChat.create({ data: { tenantId, clienteId, autorId, deAtendente, texto: body.texto, anexoKey: body.anexoKey } });
  app.events.emit('chat.mensagem', { tenantId, clienteId, mensagem: { id: m.id, texto: m.texto, deAtendente, autorId, criadaEm: m.criadaEm, anexoKey: m.anexoKey } });
  return m;
}

/** Suporte e chat no app do cliente. */
export const meSuporteRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['App do cliente'];
  const cliente = app.requireRole(Role.CLIENTE);

  app.get('/chamados', { preHandler: cliente, schema: { tags, summary: 'Meus chamados', security } }, async (req) => {
    const { db, tenantId, userId } = requestContext(req);
    return db.chamadoSuporte.findMany({ where: { tenantId, clienteId: userId }, orderBy: { createdAt: 'desc' } });
  });

  app.post('/chamados', { preHandler: cliente, schema: { tags, summary: 'Abrir chamado (pneu, bateria, pane, acidente, roubo/furto) com fotos e localização', security, body: chamadoCreateSchema } }, async (req, reply) => {
    const { db, tenantId, userId } = requestContext(req);
    if (req.body.fotos.some((f) => !chaveDoTenant(f.storageKey, tenantId))) throw new ValidationError('Foto inválida (envie por POST /uploads?pasta=chamados)');
    const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
    const sla = lerConfiguracoesTenant(tenant?.configuracoes).slaChamadoHoras * (SLA_FATOR[req.body.categoria] ?? 1);
    const loc = await db.locacao.findFirst({ where: { tenantId, clienteId: userId, status: { in: ['ATIVA', 'VENCIDA'] } }, select: { motoId: true } });
    const c = await db.chamadoSuporte.create({ data: { ...req.body, tenantId, clienteId: userId, motoId: loc?.motoId, slaAte: new Date(Date.now() + sla * 3_600_000) } });
    const urgente = req.body.categoria === 'ACIDENTE' || req.body.categoria === 'ROUBO_FURTO';
    if (urgente && loc?.motoId) {
      const a = await db.alerta.create({ data: { tenantId, motoId: loc.motoId, tipo: 'VIOLACAO', severidade: 'CRITICO', mensagem: `Chamado urgente: ${req.body.categoria} — ${req.body.descricao.slice(0, 80)}`, dados: { chamadoId: c.id, lat: req.body.lat, lng: req.body.lng } } });
      app.events.emit('alerta.criado', { tenantId, alertaId: a.id, tipo: a.tipo, motoId: loc.motoId, mensagem: a.mensagem, severidade: a.severidade });
    }
    await app.notifier.notificarEquipe(tenantId, ['ATENDIMENTO', 'OPERACAO'], { tipo: 'CHAMADO_NOVO', titulo: `${urgente ? '🚨 ' : ''}Novo chamado: ${req.body.categoria}`, corpo: req.body.descricao.slice(0, 120), dados: { chamadoId: c.id }, chaveDedupe: `chamado:${c.id}` });
    return reply.status(201).send(c);
  });

  app.get('/chat', { preHandler: cliente, schema: { tags, summary: 'Minhas mensagens com a central', security } }, async (req) => {
    const { db, tenantId, userId } = requestContext(req);
    await db.mensagemChat.updateMany({ where: { tenantId, clienteId: userId, deAtendente: true, lidaEm: null }, data: { lidaEm: new Date() } });
    return db.mensagemChat.findMany({ where: { tenantId, clienteId: userId }, orderBy: { criadaEm: 'asc' }, take: 500, select: { id: true, texto: true, deAtendente: true, anexoKey: true, criadaEm: true, lidaEm: true } });
  });

  app.post('/chat', { preHandler: cliente, schema: { tags, summary: 'Enviar mensagem para a central', security, body: mensagemCreateSchema } }, async (req, reply) => {
    const { tenantId, userId } = requestContext(req);
    return reply.status(201).send(await enviarMensagem(app, tenantId, userId, userId, false, req.body));
  });

  app.get('/contatos', { preHandler: cliente, schema: { tags, summary: 'Canais alternativos (WhatsApp/telefone)', security } }, async () => ({
    // TODO(config): mover para Tenant.configuracoes (telefone/WhatsApp da central por tenant).
    whatsapp: '+5534999990000',
    telefone: '+553432100000',
  }));
};
