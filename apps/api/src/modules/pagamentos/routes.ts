import type { Prisma } from '@prisma/client';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { baixaManualSchema, cobrarSchema, estornoSchema, formatarBRL, gerarPixCopiaECola, idParamSchema, lerConfiguracoesTenant, normalizarChavePix, pagamentoAvulsoSchema, pagamentoListQuerySchema, pagamentoResponseSchema, Role } from '@mobloc/shared';
import { requestContext } from '@/lib/request-context';
import { erros, security } from '@/lib/route-schemas';
import { buildMeta, toSkipTake } from '@/lib/pagination';
import { BusinessRuleError, NotFoundError, UnauthorizedError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { PagamentoService } from './service';
import { CartaoOnlineService } from './cartao-online';
import { avisarEquipe } from '@/modules/alertas/equipe';
import { chaveDoTenant } from '@/lib/storage-keys';

export function criarPagamentoService(app: Parameters<FastifyPluginAsyncZod>[0]) {
  return new PagamentoService({
    prisma: app.prisma,
    gateway: (tenantId: string) => app.integracoes.pagamento(tenantId),
    notifier: app.notifier,
    events: app.events,
    log: app.log,
    bloqueio: new BloqueioService(app.prisma, (tenantId) => app.integracoes.tracker(tenantId), app.log, { blockMaxSpeedKmh: app.env.BLOCK_MAX_SPEED_KMH, notifier: app.notifier, events: app.events }),
  });
}

export function criarCartaoOnlineService(app: Parameters<FastifyPluginAsyncZod>[0]) {
  return new CartaoOnlineService({ prisma: app.prisma, cartaoOnline: (t) => app.integracoes.cartaoOnline(t), pagamentos: criarPagamentoService(app), log: app.log });
}

/** Dados do recebedor do PIX: o que a empresa configurou ou, sem isso, a razão social e a cidade do contrato. */
function recebedorPix(cfg: ReturnType<typeof lerConfiguracoesTenant>, nomeEmpresa: string) {
  const cidade = cfg.pixCidade || cfg.contratoCidade.split('/')[0]?.trim() || '';
  return { chave: cfg.pixChave, recebedor: cfg.pixRecebedor || cfg.contratoRazaoSocial || nomeEmpresa, cidade };
}

/** Financeiro (painel) e pagamentos do próprio cliente (app). */
export const pagamentoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Financeiro'];
  const service = criarPagamentoService(app);
  const financeiro = app.requirePermission('pagamentos.gerenciar');
  const ler = app.requirePermission('pagamentos.ver');

  app.get('/config-publica', { preHandler: app.authenticate, schema: { tags, summary: 'Chave pública do gateway da empresa (tokenização de cartão no app/painel)', security, response: { 200: z.object({ provider: z.string(), publicKey: z.string().nullable(), pagamentoOnline: z.boolean() }) } } }, async (req) =>
    app.integracoes.pagarmePublicKey(req.user.tenantId),
  );

  app.get('/', { preHandler: ler, schema: { tags, summary: 'Listar pagamentos (faturas)', security, querystring: pagamentoListQuerySchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const q = req.query;
    const where = {
      tenantId,
      ...(q.status ? { status: q.status } : q.situacao === 'ABERTOS' || q.situacao === 'PIX_INFORMADO' ? { status: { in: ['PENDENTE' as const, 'ATRASADO' as const] } } : {}),
      // Cliente avisou que pagou o PIX na chave: o financeiro confere no banco e dá baixa.
      ...(q.situacao === 'PIX_INFORMADO' ? { informadoPagoEm: { not: null } } : {}),
      ...(q.tipo ? { tipo: q.tipo } : {}),
      ...(q.locacaoId ? { locacaoId: q.locacaoId } : {}),
      ...(q.clienteId || q.busca
        ? {
            AND: [
              ...(q.clienteId ? [{ OR: [{ locacao: { clienteId: q.clienteId } }, { reserva: { clienteId: q.clienteId } }] }] : []),
              ...(q.busca ? [{ OR: [{ locacao: { cliente: filtroCliente(q.busca) } }, { reserva: { cliente: filtroCliente(q.busca) } }] }] : []),
            ],
          }
        : {}),
      ...(q.vencimentoDe || q.vencimentoAte ? { vencimento: { ...(q.vencimentoDe ? { gte: q.vencimentoDe } : {}), ...(q.vencimentoAte ? { lte: q.vencimentoAte } : {}) } } : {}),
    };
    const [data, total, somas] = await Promise.all([
      db.pagamento.findMany({
        where,
        orderBy: q.situacao === 'PIX_INFORMADO' ? { informadoPagoEm: 'asc' } : { vencimento: 'desc' },
        include: { partes: { orderBy: { createdAt: 'asc' } }, locacao: { select: { id: true, cliente: { select: { id: true, nome: true } }, moto: { select: { nome: true, cor: true, chassi: true, modelo: true } } } }, reserva: { select: { id: true, cliente: { select: { id: true, nome: true } }, moto: { select: { nome: true, cor: true, chassi: true, modelo: true } } } } },
        omit: { gatewayPayload: true },
        ...toSkipTake(q),
      }),
      db.pagamento.count({ where }),
      db.pagamento.groupBy({ by: ['status'], where, _sum: { valorCentavos: true } }),
    ]);
    // Resumo do dia/mês, independente dos filtros da tabela.
    // "Hoje" no horário de Brasília (UTC-3, sem horário de verão), independente do fuso do servidor.
    const FUSO_MS = 3 * 3_600_000;
    const local = new Date(Date.now() - FUSO_MS);
    const inicioDia = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + FUSO_MS);
    const fimDia = new Date(inicioDia.getTime() + 86_400_000);
    const inicioMes = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + FUSO_MS);
    const soma = (w: Prisma.PagamentoWhereInput, campo: 'valorCentavos' | 'valorPagoCentavos' = 'valorCentavos') =>
      db.pagamento.aggregate({ where: { tenantId, ...w }, _sum: { [campo]: true }, _count: true }).then((r) => ({ valor: (r._sum as Record<string, number | null>)[campo] ?? 0, quantidade: r._count }));
    const [venceHoje, atrasado, recebidoHoje, recebidoMes] = await Promise.all([
      soma({ status: { in: ['PENDENTE', 'ATRASADO'] }, vencimento: { lt: fimDia, gte: inicioDia } }),
      soma({ status: { in: ['PENDENTE', 'ATRASADO'] }, vencimento: { lt: inicioDia } }),
      soma({ status: 'PAGO', pagoEm: { gte: inicioDia, lt: fimDia } }, 'valorPagoCentavos'),
      soma({ status: 'PAGO', pagoEm: { gte: inicioMes } }, 'valorPagoCentavos'),
    ]);
    return { data, meta: buildMeta(q, total), totais: Object.fromEntries(somas.map((s) => [s.status, s._sum.valorCentavos ?? 0])), resumo: { venceHoje, atrasado, recebidoHoje, recebidoMes } };
  });

  app.post('/', { preHandler: financeiro, schema: { tags, summary: 'Lançar cobrança avulsa (multa, avaria, outro)', security, body: pagamentoAvulsoSchema, response: { 201: pagamentoResponseSchema, ...erros } } }, async (req, reply) => {
    const ctx = requestContext(req);
    const loc = await ctx.db.locacao.findFirst({ where: { id: req.body.locacaoId, tenantId: ctx.tenantId, deletedAt: null } });
    if (!loc) throw new NotFoundError('Locação');
    const p = await ctx.db.pagamento.create({ data: { ...req.body, tenantId: ctx.tenantId, status: 'PENDENTE' } });
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'COBRANCA_AVULSA_LANCADA', entidade: 'Pagamento', entidadeId: p.id, depois: p });
    return reply.status(201).send(p);
  });

  app.post('/:id/cobrar', { preHandler: app.requirePermission('pagamentos.cobrar', { cliente: true }), schema: { tags, summary: 'Gerar cobrança PIX ou cartão no gateway', security, params: idParamSchema, body: cobrarSchema, response: { 200: pagamentoResponseSchema, ...erros, 502: erros[400] } } }, async (req) => {
    const ctx = requestContext(req);
    // Em produção sem gateway real, a cobrança seria simulada (PIX de mentira): orienta a baixa manual.
    if (!(await app.integracoes.pagarmePublicKey(ctx.tenantId)).pagamentoOnline) {
      throw new BusinessRuleError('Pagamento online ainda não está ativo. Receba na loja e registre a baixa manual.', 'PAGAMENTO_ONLINE_INDISPONIVEL');
    }
    return service.cobrar(ctx.tenantId, req.params.id, req.body, { userId: ctx.userId, role: ctx.role }, ctx.audit);
  });

  app.get('/:id/comprovante', { preHandler: app.requirePermission(['pagamentos.receber', 'pagamentos.gerenciar']), schema: { tags, summary: 'Comprovante do PIX enviado pelo cliente (URL temporária, acesso auditado)', security, params: idParamSchema, response: { 200: z.object({ url: z.string() }), ...erros } } }, async (req) => {
    const ctx = requestContext(req);
    const p = await ctx.db.pagamento.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId }, select: { id: true, comprovanteKey: true } });
    if (!p?.comprovanteKey) throw new NotFoundError('Comprovante');
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'COMPROVANTE_PIX_ACESSADO', entidade: 'Pagamento', entidadeId: p.id });
    return { url: await app.storage.signedUrl(p.comprovanteKey) };
  });

  app.post('/:id/baixa-manual', { preHandler: app.requirePermission('pagamentos.receber'), schema: { tags, summary: 'Receber no balcão: dinheiro (com troco), PIX e cartão na maquininha (crédito/débito, parcelas), uma ou várias formas — auditado', security, params: idParamSchema, body: baixaManualSchema, response: { 200: pagamentoResponseSchema, ...erros } } }, async (req) => {
    const ctx = requestContext(req);
    await service.baixaManual(ctx.tenantId, req.params.id, req.body, ctx.userId);
    return ctx.db.pagamento.findFirstOrThrow({ where: { id: req.params.id, tenantId: ctx.tenantId }, include: { partes: { orderBy: { createdAt: 'asc' } } }, omit: { gatewayPayload: true } });
  });

  app.post('/:id/estorno', { preHandler: app.requirePermission('pagamentos.estornar'), schema: { tags, summary: 'Estornar (pago) ou cancelar (pendente) — auditado', security, params: idParamSchema, body: estornoSchema, response: { 200: pagamentoResponseSchema, ...erros, 502: erros[400] } } }, async (req) => {
    const ctx = requestContext(req);
    return service.estornar(ctx.tenantId, req.params.id, req.body, ctx.audit);
  });

  app.post('/conciliar', { preHandler: app.requirePermission('pagamentos.exportar'), schema: { tags, summary: 'Conciliar pendentes consultando o gateway', security } }, async (req) => service.conciliar(req.user.tenantId));

  app.get('/exportar', { preHandler: app.requirePermission('pagamentos.exportar'), schema: { tags, summary: 'Exportar recebíveis (CSV para ERP)', security, querystring: pagamentoListQuerySchema.omit({ page: true, pageSize: true }) } }, async (req, reply) => {
    const { db, tenantId } = requestContext(req);
    const linhas = await db.pagamento.findMany({
      where: { tenantId, ...(req.query.status ? { status: req.query.status } : {}) },
      include: { locacao: { select: { cliente: { select: { nome: true, cpf: true } }, moto: { select: { nome: true, cor: true, chassi: true } } } }, reserva: { select: { cliente: { select: { nome: true, cpf: true } }, moto: { select: { nome: true, cor: true, chassi: true } } } } },
      orderBy: { vencimento: 'asc' },
      take: 50_000,
    });
    const csv = [
      'id;tipo;status;metodo;valor;valor_pago;vencimento;pago_em;cliente;cpf;chassi;gateway_charge',
      ...linhas.map((p) =>
        [p.id, p.tipo, p.status, p.metodo, (p.valorCentavos / 100).toFixed(2), p.valorPagoCentavos ? (p.valorPagoCentavos / 100).toFixed(2) : '', p.vencimento.toISOString(), p.pagoEm?.toISOString() ?? '', (p.locacao ?? p.reserva)?.cliente.nome ?? '', (p.locacao ?? p.reserva)?.cliente.cpf ?? '', (p.locacao ?? p.reserva)?.moto.chassi ?? '', p.gatewayChargeId ?? ''].join(';'),
      ),
    ].join('\n');
    return reply.type('text/csv; charset=utf-8').header('Content-Disposition', 'attachment; filename="recebiveis.csv"').send(csv);
  });
};

/** Pagamentos e cartões no app do cliente. */
export const mePagamentoRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['App do cliente'];
  const service = criarPagamentoService(app);
  const cliente = app.requireRole(Role.CLIENTE);

  app.get('/pagamentos', { preHandler: cliente, schema: { tags, summary: 'Minhas faturas (abertas e pagas)', security, querystring: z.object({ status: z.enum(['abertos', 'pagos', 'todos']).default('todos') }) } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    const status = req.query.status === 'abertos' ? { in: ['PENDENTE', 'ATRASADO'] as const } : req.query.status === 'pagos' ? { in: ['PAGO'] as const } : undefined;
    return db.pagamento.findMany({
      where: { tenantId, OR: [{ locacao: { clienteId: userId } }, { reserva: { clienteId: userId } }], ...(status ? { status: { in: [...status.in] } } : {}) },
      orderBy: { vencimento: 'desc' },
      omit: { gatewayPayload: true, baixaManualPorId: true },
    });
  });

  const cartaoOnline = criarCartaoOnlineService(app);

  /** Fatura aberta do próprio cliente (pela locação ou pela reserva). */
  const faturaDoCliente = async (req: Parameters<typeof requestContext>[0], id: string) => {
    const { db, userId, tenantId } = requestContext(req);
    const p = await db.pagamento.findFirst({ where: { id, tenantId, OR: [{ locacao: { clienteId: userId } }, { reserva: { clienteId: userId } }] }, select: { id: true, status: true, valorCentavos: true, tipo: true, informadoPagoEm: true, locacaoId: true, reservaId: true } });
    if (!p) throw new NotFoundError('Pagamento', { id });
    return p;
  };

  app.get('/pagamentos/formas', { preHandler: cliente, schema: { tags, summary: 'Formas de pagamento no app: PIX pela chave da empresa e cartão de crédito/débito (Link de Pagamento Cielo)', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const t = await db.tenant.findFirst({ where: { id: tenantId }, select: { configuracoes: true } });
    const cfg = lerConfiguracoesTenant(t?.configuracoes);
    return { pix: { ativo: !!normalizarChavePix(cfg.pixChave) }, cartao: await cartaoOnline.disponivel(tenantId) };
  });

  app.get('/pagamentos/:id/pix', { preHandler: cliente, schema: { tags, summary: 'PIX copia e cola (BR Code) com o valor exato da fatura, na chave da empresa', security, params: idParamSchema } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const p = await faturaDoCliente(req, req.params.id);
    if (p.status !== 'PENDENTE' && p.status !== 'ATRASADO') throw new BusinessRuleError(`Esta fatura está ${p.status.toLowerCase()}`, 'PAGAMENTO_NAO_COBRAVEL');
    const t = await db.tenant.findFirst({ where: { id: tenantId }, select: { nome: true, configuracoes: true } });
    const dados = recebedorPix(lerConfiguracoesTenant(t?.configuracoes), t?.nome ?? 'Mobloc');
    if (!normalizarChavePix(dados.chave)) throw new BusinessRuleError('PIX ainda não configurado. Pague na loja.', 'PIX_NAO_CONFIGURADO');
    // txid = id da fatura: o extrato do banco mostra a qual cobrança o PIX pertence.
    const copiaECola = gerarPixCopiaECola({ ...dados, valorCentavos: p.valorCentavos, txid: p.id });
    return { copiaECola, valorCentavos: p.valorCentavos, chave: dados.chave, recebedor: dados.recebedor, informadoPagoEm: p.informadoPagoEm };
  });

  app.post('/pagamentos/:id/informar-pago', { preHandler: cliente, config: { rateLimit: { max: 10, timeWindow: '15 minutes' } }, schema: { tags, summary: 'Cliente avisa que pagou o PIX (com comprovante opcional): a equipe confere no banco e dá baixa no painel', security, params: idParamSchema, body: z.object({ comprovanteKey: z.string().max(300).optional() }) } }, async (req) => {
    const ctx = requestContext(req);
    const p = await faturaDoCliente(req, req.params.id);
    if (p.status !== 'PENDENTE' && p.status !== 'ATRASADO') throw new BusinessRuleError(`Esta fatura está ${p.status.toLowerCase()}`, 'PAGAMENTO_NAO_COBRAVEL');
    const key = req.body.comprovanteKey;
    if (key && (!chaveDoTenant(key, ctx.tenantId) || !key.includes('/comprovantes/'))) throw new BusinessRuleError('Comprovante inválido', 'COMPROVANTE_INVALIDO');
    const agora = new Date();
    await ctx.db.pagamento.update({ where: { id: p.id, tenantId: ctx.tenantId }, data: { informadoPagoEm: agora, ...(key ? { comprovanteKey: key } : {}) } });
    await registrarAuditoria(ctx.db, ctx.audit, { acao: 'PIX_INFORMADO_PELO_CLIENTE', entidade: 'Pagamento', entidadeId: p.id, depois: { informadoPagoEm: agora, comprovante: !!key } });
    const cliente = await ctx.db.user.findFirst({ where: { id: ctx.userId, tenantId: ctx.tenantId }, select: { nome: true } });
    await avisarEquipe(ctx.db, app, {
      tenantId: ctx.tenantId,
      tipo: 'PAGAMENTO_INFORMADO',
      severidade: 'ATENCAO',
      link: '/painel/financeiro?aba=pix',
      titulo: 'PIX para conferir',
      mensagem: `${cliente?.nome ?? 'Cliente'} informou o PIX de ${formatarBRL(p.valorCentavos)}${key ? ' (com comprovante)' : ''}. Confira no banco e dê baixa no Financeiro.`,
      dados: { pagamentoId: p.id, locacaoId: p.locacaoId, reservaId: p.reservaId },
      perfis: ['FINANCEIRO', 'ADMIN'],
      chaveDedupe: `pix-informado:${p.id}`,
    });
    return { informadoPagoEm: agora };
  });

  app.post('/pagamentos/:id/cartao', { preHandler: cliente, config: { rateLimit: { max: 20, timeWindow: '15 minutes' } }, schema: { tags, summary: 'Link de pagamento Cielo (crédito ou débito) para a fatura: o cliente paga na tela segura da Cielo', security, params: idParamSchema, response: { 200: z.object({ id: z.string(), url: z.string(), expiraEm: z.date() }), ...erros, 502: erros[400] } } }, async (req) => {
    const ctx = requestContext(req);
    return cartaoOnline.gerarLink(ctx.tenantId, req.params.id, ctx.userId);
  });

  app.get('/pagamentos/:id/cartao', { preHandler: cliente, schema: { tags, summary: 'Situação do pagamento com cartão (consulta a Cielo e dá baixa se aprovado)', security, params: idParamSchema, response: { 200: z.object({ situacao: z.string() }), ...erros } } }, async (req) => {
    const ctx = requestContext(req);
    return cartaoOnline.situacaoDoCliente(ctx.tenantId, req.params.id, ctx.userId);
  });

  app.get('/cartoes', { preHandler: cliente, schema: { tags, summary: 'Cartões salvos (tokenizados no gateway)', security } }, async (req) => {
    const { db, userId, tenantId } = requestContext(req);
    return db.cartaoSalvo.findMany({ where: { userId, tenantId, deletedAt: null }, select: { id: true, bandeira: true, ultimos4: true, validadeMes: true, validadeAno: true, principal: true } });
  });

  app.post('/cartoes', { preHandler: cliente, schema: { tags, summary: 'Salvar cartão (envie o cardToken gerado com a chave pública)', security, body: z.object({ cardToken: z.string().min(5) }) } }, async (req, reply) => {
    const ctx = requestContext(req);
    const c = await service.salvarCartao(ctx.tenantId, ctx.userId, req.body.cardToken);
    return reply.status(201).send({ id: c.id, bandeira: c.bandeira, ultimos4: c.ultimos4, principal: c.principal });
  });

  app.delete('/cartoes/:id', { preHandler: cliente, schema: { tags, summary: 'Remover cartão', security, params: idParamSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    await service.removerCartao(ctx.tenantId, ctx.userId, req.params.id);
    return reply.status(204).send();
  });
};

/** Webhook do gateway de pagamento (Pagar.me). */
export const webhookPagamentoRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = criarPagamentoService(app);
  app.post(
    '/pagamentos',
    {
      config: { rateLimit: { max: 1000, timeWindow: '1 minute' } },
      schema: {
        tags: ['Webhooks'],
        summary: 'Eventos do gateway de pagamento (Pagar.me: charge.paid, charge.refunded, ...)',
        description: 'Configure no Dashboard Pagar.me → Webhooks a URL `https://<api>/api/v1/webhooks/pagamentos` com Basic Auth (PAGARME_WEBHOOK_USER/PASSWORD). Idempotente pelo `id` do evento.',
        body: z.unknown(),
        response: { 200: z.object({ resultado: z.string() }) },
      },
    },
    async (req) => {
      const { valido, evento } = await app.integracoes.webhookPagamento(req.headers, req.body);
      if (!valido) throw new UnauthorizedError('Webhook não autenticado', 'INVALID_WEBHOOK_AUTH');
      if (!evento) return { resultado: 'IGNORADO' };
      return { resultado: await service.processarWebhook(evento) };
    },
  );
};

/** Notificação do Link de Pagamento Cielo: só dispara a consulta autenticada das cobranças da empresa. */
export const webhookCartaoOnlineRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = criarCartaoOnlineService(app);
  app.post(
    '/cielo-link/:tenantId',
    {
      config: { rateLimit: { max: 300, timeWindow: '1 minute' } },
      schema: {
        tags: ['Webhooks'],
        summary: 'Notificações do Link de Pagamento Cielo (mudança de status)',
        description: 'No site Cielo → Configurações da loja, informe a URL de mudança de status `https://<api>/api/v1/webhooks/cielo-link/<id da empresa>`. O corpo nunca é usado como prova de pagamento: a API consulta a Cielo com as credenciais da empresa.',
        params: z.object({ tenantId: z.string().min(1).max(40) }),
        body: z.unknown(),
        response: { 200: z.object({ resultado: z.string() }) },
      },
    },
    async (req) => {
      try {
        const r = await service.sincronizarPendentes(new Date(), req.params.tenantId);
        return { resultado: `CONFERIDAS:${r.conferidas}` };
      } catch (err) {
        req.log.warn({ err }, 'Notificação do Link Cielo não processada');
        return { resultado: 'ERRO' };
      }
    },
  );
};

/** Cliente por nome, CPF (só dígitos) ou telefone. */
function filtroCliente(busca: string): Prisma.UserWhereInput {
  const digitos = busca.replace(/\D/g, '');
  return {
    OR: [
      { nome: { contains: busca, mode: 'insensitive' } },
      ...(digitos.length >= 3 ? [{ cpf: { contains: digitos } }, { telefone: { contains: digitos } }] : []),
    ],
  };
}
