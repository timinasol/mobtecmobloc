import { criarContratoService } from '@/modules/contratos/factory';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { idParamSchema, rastreadorOnline, lerConfiguracoesTenant, reservaCreateSchema, Role } from '@mobloc/shared';
import { requestContext, type RequestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { LocacaoService } from '@/modules/locacoes/service';

/** Minutos para pagar a reserva antes de liberar a moto. Após o pagamento, vale `reservaHoras` do tenant. */
const MINUTOS_PARA_PAGAR = 30;

async function criarReserva(ctx: RequestContext, input: { motoId: string; planoId: string; clienteId: string }, peloCliente = false) {
  return ctx.db.$transaction(async (tx) => {
    const [cliente, moto, plano, tenant] = await Promise.all([
      tx.user.findFirst({ where: { id: input.clienteId, tenantId: ctx.tenantId, role: 'CLIENTE', deletedAt: null }, include: { clienteProfile: true } }),
      tx.moto.findFirst({ where: { id: input.motoId, tenantId: ctx.tenantId, deletedAt: null } }),
      tx.plano.findFirst({ where: { id: input.planoId, tenantId: ctx.tenantId, ativo: true, deletedAt: null, ...(peloCliente ? { visivelCliente: true } : {}) } }),
      tx.tenant.findUnique({ where: { id: ctx.tenantId } }),
    ]);
    if (!cliente) throw new NotFoundError('Cliente');
    if (cliente.clienteProfile?.statusKyc !== 'APROVADO') throw new BusinessRuleError('Cadastro (KYC) ainda não aprovado', 'KYC_NAO_APROVADO');
    if (cliente.clienteProfile.listaRestritiva) throw new BusinessRuleError('Cliente restrito', 'CLIENTE_RESTRITO');
    if (!plano) throw new NotFoundError('Plano');
    if (!moto || !moto.imeiRastreador) throw new NotFoundError('Moto');
    const cfg = lerConfiguracoesTenant(tenant?.configuracoes);
    if (!rastreadorOnline(moto.ultimaComunicacaoEm, cfg.rastreadorOnlineHoras)) throw new BusinessRuleError('Moto temporariamente indisponível (rastreador offline)', 'RASTREADOR_OFFLINE');
    const ativa = await tx.reserva.count({ where: { clienteId: cliente.id, tenantId: ctx.tenantId, status: { in: ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'] } } });
    if (ativa) throw new ConflictError('Você já tem uma reserva ativa', 'RESERVA_EXISTENTE');
    const ok = await tx.moto.updateMany({ where: { id: moto.id, tenantId: ctx.tenantId, status: 'DISPONIVEL' }, data: { status: 'RESERVADA' } });
    if (!ok.count) throw new ConflictError('Moto não está mais disponível', 'MOTO_INDISPONIVEL');
    const reserva = await tx.reserva.create({
      data: { tenantId: ctx.tenantId, clienteId: cliente.id, motoId: moto.id, planoId: plano.id, expiraEm: new Date(Date.now() + MINUTOS_PARA_PAGAR * 60_000) },
    });
    const pagamento = await tx.pagamento.create({
      data: { tenantId: ctx.tenantId, reservaId: reserva.id, tipo: 'LOCACAO', descricao: `Reserva + 1º período ${plano.nome} + caução`, valorCentavos: plano.valorCentavos + plano.caucaoCentavos, vencimento: reserva.expiraEm, metodo: 'PIX' },
    });
    await registrarAuditoria(tx, ctx.audit, { acao: 'RESERVA_CRIADA', entidade: 'Reserva', entidadeId: reserva.id, depois: { ...reserva, pagamentoId: pagamento.id } });
    return { ...reserva, pagamento };
  });
}

export const reservaRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Reservas'];
  const contratos = criarContratoService(app);
  const operar = app.requirePermission('reservas.operar');

  app.get('/', { preHandler: app.requirePermission('reservas.ver'), schema: { tags, summary: 'Fila de reservas', security, querystring: z.object({ status: z.enum(['AGUARDANDO_PAGAMENTO', 'CONFIRMADA', 'CONVERTIDA', 'EXPIRADA', 'CANCELADA']).optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.reserva.findMany({
      where: { tenantId, ...(req.query.status ? { status: req.query.status } : {}) },
      include: { cliente: { select: { id: true, nome: true, telefone: true } }, moto: { select: { nome: true, id: true, chassi: true, modelo: true, cor: true } }, pagamentos: { select: { id: true, status: true, valorCentavos: true } } },
      orderBy: { expiraEm: 'asc' },
      take: 200,
    });
  });

  app.post('/', { preHandler: operar, schema: { tags, summary: 'Criar reserva em nome do cliente', security, body: reservaCreateSchema } }, async (req, reply) => {
    if (!req.body.clienteId) throw new ValidationError('Informe clienteId');
    return reply.status(201).send(await criarReserva(requestContext(req), { ...req.body, clienteId: req.body.clienteId }));
  });

  app.post('/:id/converter', { preHandler: operar, schema: { tags, summary: 'Converter reserva confirmada (paga) em locação', security, params: idParamSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    const reserva = await ctx.db.reserva.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId } });
    if (!reserva) throw new NotFoundError('Reserva');
    const service = new LocacaoService(ctx.db, ctx.tenantId, { contratos, log: req.log });
    const loc = await service.abrir({ clienteId: reserva.clienteId, motoId: reserva.motoId, planoId: reserva.planoId, metodoPagamento: 'PIX' }, ctx.audit, { reservaId: reserva.id });
    return reply.status(201).send(loc);
  });

  app.post('/:id/cancelar', { preHandler: operar, schema: { tags, summary: 'Cancelar reserva (libera a moto)', security, params: idParamSchema, body: z.object({ motivo: z.string().min(3) }) } }, async (req) => {
    const ctx = requestContext(req);
    return cancelarReserva(ctx, req.params.id, req.body.motivo);
  });
};

async function cancelarReserva(ctx: RequestContext, id: string, motivo: string, clienteId?: string) {
  return ctx.db.$transaction(async (tx) => {
    const r = await tx.reserva.findFirst({ where: { id, tenantId: ctx.tenantId, ...(clienteId ? { clienteId } : {}) }, include: { pagamentos: true } });
    if (!r) throw new NotFoundError('Reserva');
    if (r.status !== 'AGUARDANDO_PAGAMENTO' && r.status !== 'CONFIRMADA') throw new BusinessRuleError(`Reserva está ${r.status}`, 'RESERVA_NAO_CANCELAVEL');
    await tx.reserva.update({ where: { id, tenantId: ctx.tenantId }, data: { status: 'CANCELADA' } });
    await tx.moto.updateMany({ where: { id: r.motoId, tenantId: ctx.tenantId, status: 'RESERVADA' }, data: { status: 'DISPONIVEL' } });
    // Cobrança da reserva que não foi paga some do financeiro: sem dinheiro recebido, não há o que registrar.
    // Exceção: cobrança já emitida no gateway (PIX/boleto real) fica como CANCELADO para rastrear um pagamento tardio.
    const abertos = r.pagamentos.filter((p) => p.status === 'PENDENTE' || p.status === 'ATRASADO' || p.status === 'CANCELADO');
    const removidos = abertos.filter((p) => !p.gatewayChargeId);
    const mantidos = abertos.filter((p) => p.gatewayChargeId && p.status !== 'CANCELADO');
    if (removidos.length) await tx.pagamento.deleteMany({ where: { id: { in: removidos.map((p) => p.id) }, tenantId: ctx.tenantId } });
    if (mantidos.length) await tx.pagamento.updateMany({ where: { id: { in: mantidos.map((p) => p.id) }, tenantId: ctx.tenantId }, data: { status: 'CANCELADO' } });
    const pago = r.pagamentos.find((p) => p.status === 'PAGO');
    await registrarAuditoria(tx, ctx.audit, {
      acao: 'RESERVA_CANCELADA', entidade: 'Reserva', entidadeId: id,
      antes: { status: r.status },
      depois: {
        motivo,
        pagamentoAEstornar: pago?.id ?? null,
        cobrancasRemovidas: removidos.map((p) => ({ id: p.id, valorCentavos: p.valorCentavos, status: p.status })),
        cobrancasCanceladasNoGateway: mantidos.map((p) => p.id),
      },
    });
    return { ok: true, pagamentoAEstornar: pago?.id ?? null };
  });
}

/** Estoque e reservas no app do cliente. */
export const meReservaRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['App do cliente'];
  const cliente = app.requireRole(Role.CLIENTE);

  app.get('/motos-disponiveis', { preHandler: cliente, schema: { tags, summary: 'Estoque: motos disponíveis (filtro por modelo, cor, autonomia, ponto)', security, querystring: z.object({ busca: z.string().trim().max(60).optional(), modelo: z.string().optional(), cor: z.string().optional(), autonomiaMin: z.coerce.number().optional(), pontoRetiradaId: z.string().optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
    const cfg = lerConfiguracoesTenant(tenant?.configuracoes);
    const q = req.query;
    const motos = await db.moto.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: 'DISPONIVEL',
        imeiRastreador: { not: null },
        ultimaComunicacaoEm: { gte: new Date(Date.now() - cfg.rastreadorOnlineHoras * 3_600_000) },
        ...(q.modelo ? { modelo: { contains: q.modelo, mode: 'insensitive' } } : {}),
        ...(q.busca ? { OR: (['nome', 'modelo', 'cor', 'marca'] as const).map((campo) => ({ [campo]: { contains: q.busca, mode: 'insensitive' as const } })) } : {}),
        ...(q.cor ? { cor: { contains: q.cor, mode: 'insensitive' } } : {}),
        ...(q.autonomiaMin ? { autonomiaKm: { gte: q.autonomiaMin } } : {}),
        ...(q.pontoRetiradaId ? { pontoRetiradaId: q.pontoRetiradaId } : {}),
      },
      // Sem IMEI/posição/chassi completo para o cliente.
      select: { id: true, nome: true, modelo: true, marca: true, cor: true, ano: true, autonomiaKm: true, potenciaW: true, bateriaAtual: true, fotos: true, valorDiariaRefCentavos: true, pontoRetirada: { select: { id: true, nome: true, endereco: true, lat: true, lng: true, telefone: true, horario: true } } },
      orderBy: [{ nome: 'asc' }, { bateriaAtual: 'desc' }],
    });
    return Promise.all(
      motos.map(async (m) => ({
        ...m,
        fotos: await Promise.all((Array.isArray(m.fotos) ? (m.fotos as Array<{ storageKey: string }>) : []).map(async (f) => ({ ...f, url: await app.storage.signedUrl(f.storageKey) }))),
      })),
    );
  });

  app.get('/pontos', { preHandler: cliente, schema: { tags, summary: 'Pontos de retirada', security } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.pontoRetirada.findMany({ where: { tenantId, ativo: true }, orderBy: { nome: 'asc' } });
  });

  app.get('/reservas', { preHandler: cliente, schema: { tags, summary: 'Minhas reservas', security } }, async (req) => {
    const { db, tenantId, userId } = requestContext(req);
    return db.reserva.findMany({ where: { tenantId, clienteId: userId }, include: { moto: { select: { nome: true, modelo: true, cor: true } }, pagamentos: { omit: { gatewayPayload: true } } }, orderBy: { createdAt: 'desc' } });
  });

  app.post('/reservas', { preHandler: cliente, schema: { tags, summary: 'Reservar moto (confirmada após pagamento; expira se não pagar)', security, body: reservaCreateSchema.omit({ clienteId: true }) } }, async (req, reply) => {
    const ctx = requestContext(req);
    return reply.status(201).send(await criarReserva(ctx, { ...req.body, clienteId: ctx.userId }, true));
  });

  app.post('/reservas/:id/cancelar', { preHandler: cliente, schema: { tags, summary: 'Cancelar minha reserva', security, params: idParamSchema } }, async (req) => {
    const ctx = requestContext(req);
    return cancelarReserva(ctx, req.params.id, 'Cancelada pelo cliente', ctx.userId);
  });
};
