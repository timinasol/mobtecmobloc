import { criarContratoService } from '@/modules/contratos/factory';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { formatarBRL, idParamSchema, rastreadorOnline, lerConfiguracoesTenant, reservaCreateSchema, Role, rotuloMotoCliente, exclusaoLoteSchema, resultadoExclusaoLoteSchema } from '@mobloc/shared';
import { requestContext, type RequestContext } from '@/lib/request-context';
import { security } from '@/lib/route-schemas';
import { excluirEmLote } from '@/lib/lote';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import { LocacaoService } from '@/modules/locacoes/service';
import { avisarEquipe } from '@/modules/alertas/equipe';
import { avisarLocacaoNova } from '@/modules/locacoes/avisos';
import { motoParaCliente } from '@/modules/me/moto-cliente';
import { conveniosDoCliente, filtroPlanosDoCliente } from '@/modules/convenios/service';

/** Reserva pela equipe: minutos para pagar antes de liberar a moto. Depois do pagamento vale `reservaHoras` do tenant. */
const MINUTOS_PARA_PAGAR = 30;

/** Perfis avisados de reservas, trocas e arrependimentos feitos no app. */
const EQUIPE_RESERVAS = ['OPERACAO', 'ATENDIMENTO', 'FINANCEIRO', 'ADMIN'];

async function criarReserva(ctx: RequestContext, input: { motoId: string; planoId: string; clienteId: string }, peloCliente = false) {
  // Cliente: planos visíveis e os do convênio liberado para ele (ex.: hóspede do hotel).
  const convenios = peloCliente ? await conveniosDoCliente(ctx.db, ctx.tenantId, input.clienteId) : [];
  return ctx.db.$transaction(async (tx) => {
    const [cliente, moto, plano, tenant] = await Promise.all([
      tx.user.findFirst({ where: { id: input.clienteId, tenantId: ctx.tenantId, role: 'CLIENTE', deletedAt: null }, include: { clienteProfile: true } }),
      tx.moto.findFirst({ where: { id: input.motoId, tenantId: ctx.tenantId, deletedAt: null } }),
      tx.plano.findFirst({ where: { id: input.planoId, tenantId: ctx.tenantId, ativo: true, deletedAt: null, ...(peloCliente ? filtroPlanosDoCliente(convenios) : {}) } }),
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
    // Pelo app: prazo curto para pagar E retirar (reservaAppMinutos); passou, a reserva cai e a moto volta ao estoque.
    const minutos = peloCliente ? cfg.reservaAppMinutos : MINUTOS_PARA_PAGAR;
    const reserva = await tx.reserva.create({
      data: { tenantId: ctx.tenantId, clienteId: cliente.id, motoId: moto.id, planoId: plano.id, peloApp: peloCliente, expiraEm: new Date(Date.now() + minutos * 60_000) },
    });
    const pagamento = await tx.pagamento.create({
      data: { tenantId: ctx.tenantId, reservaId: reserva.id, tipo: 'LOCACAO', descricao: `Reserva + 1º período ${plano.nome} + caução`, valorCentavos: plano.valorCentavos + plano.caucaoCentavos, vencimento: reserva.expiraEm, metodo: 'PIX' },
    });
    await registrarAuditoria(tx, ctx.audit, { acao: 'RESERVA_CRIADA', entidade: 'Reserva', entidadeId: reserva.id, depois: { ...reserva, pagamentoId: pagamento.id } });
    return { ...reserva, pagamento, clienteNome: cliente.nome, motoCor: moto.cor, motoNome: moto.nome, planoNome: plano.nome };
  });
}

/** Mensagem curta da moto para a equipe: nome interno e cor (a equipe acha a moto pelo nome). */
const motoEquipe = (nome: string | null, cor: string | null) => [nome, cor].filter(Boolean).join(' · ') || 'moto';

export const reservaRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['Reservas'];
  const contratos = criarContratoService(app);
  const operar = app.requirePermission('reservas.operar');

  app.get('/', { preHandler: app.requirePermission('reservas.ver'), schema: { tags, summary: 'Fila de reservas', security, querystring: z.object({ status: z.enum(['AGUARDANDO_PAGAMENTO', 'CONFIRMADA', 'CONVERTIDA', 'EXPIRADA', 'CANCELADA']).optional() }) } }, async (req) => {
    const { db, tenantId } = requestContext(req);
    return db.reserva.findMany({
      where: { tenantId, deletedAt: null, ...(req.query.status ? { status: req.query.status } : {}) },
      include: { cliente: { select: { id: true, nome: true, telefone: true } }, moto: { select: { nome: true, id: true, chassi: true, modelo: true, cor: true } }, pagamentos: { select: { id: true, status: true, valorCentavos: true } } },
      orderBy: { expiraEm: 'asc' },
      take: 200,
    });
  });

  app.post('/', { preHandler: operar, schema: { tags, summary: 'Criar reserva em nome do cliente', security, body: reservaCreateSchema } }, async (req, reply) => {
    if (!req.body.clienteId) throw new ValidationError('Informe clienteId');
    const ctx = requestContext(req);
    const r = await criarReserva(ctx, { ...req.body, clienteId: req.body.clienteId });
    await avisarEquipe(ctx.db, app, {
      tenantId: ctx.tenantId,
      tipo: 'RESERVA_NOVA',
      severidade: 'INFO',
      motoId: r.motoId,
      mensagem: `Reserva no balcão: ${r.clienteNome} · ${motoEquipe(r.motoNome, r.motoCor)} · ${formatarBRL(r.pagamento.valorCentavos)} aguardando pagamento (por ${req.user.nome}).`,
      dados: { reservaId: r.id, pagamentoId: r.pagamento.id, clienteId: r.clienteId },
      link: '/painel/reservas',
      autorId: ctx.userId,
      titulo: 'Nova reserva',
    });
    return reply.status(201).send(r);
  });

  app.post('/:id/converter', { preHandler: operar, schema: { tags, summary: 'Converter reserva confirmada (paga) em locação', security, params: idParamSchema } }, async (req, reply) => {
    const ctx = requestContext(req);
    const reserva = await ctx.db.reserva.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId } });
    if (!reserva) throw new NotFoundError('Reserva');
    const service = new LocacaoService(ctx.db, ctx.tenantId, { contratos, log: req.log });
    const loc = await service.abrir({ clienteId: reserva.clienteId, motoId: reserva.motoId, planoId: reserva.planoId, metodoPagamento: 'PIX' }, ctx.audit, { reservaId: reserva.id });
    await avisarLocacaoNova(ctx, app, loc.id, req.user.nome);
    return reply.status(201).send(loc);
  });

  app.post('/:id/cancelar', { preHandler: operar, schema: { tags, summary: 'Cancelar reserva (libera a moto)', security, params: idParamSchema, body: z.object({ motivo: z.string().min(3) }) } }, async (req) => {
    const ctx = requestContext(req);
    return cancelarReserva(ctx, req.params.id, req.body.motivo);
  });

  app.post(
    '/excluir-lote',
    {
      preHandler: app.requirePermission('reservas.excluir'),
      schema: {
        tags,
        summary: 'Excluir várias reservas de uma vez',
        description: 'Aguardando pagamento: cancela (libera a moto) e exclui. Expirada, cancelada ou convertida: exclui. Paga e ainda valendo: recusada (cancele pela reserva para tratar o estorno). Pagamentos recebidos ficam no financeiro. Até 100 por vez. Auditado.',
        security,
        body: exclusaoLoteSchema,
        response: { 200: resultadoExclusaoLoteSchema },
      },
    },
    async (req) => {
      const ctx = requestContext(req);
      return excluirEmLote(req.body.ids, (id) => excluirReserva(ctx, id, req.body.motivo));
    },
  );
};

async function excluirReserva(ctx: RequestContext, id: string, motivo: string) {
  const r = await ctx.db.reserva.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null }, select: { status: true } });
  if (!r) throw new NotFoundError('Reserva');
  if (r.status === 'CONFIRMADA') {
    throw new BusinessRuleError('Reserva paga e ainda valendo: cancele pela reserva (o pagamento vai para estorno ou crédito) antes de excluir.', 'RESERVA_PAGA');
  }
  if (r.status === 'AGUARDANDO_PAGAMENTO') await cancelarReserva(ctx, id, motivo);
  await ctx.db.$transaction(async (tx) => {
    await tx.reserva.update({ where: { id, tenantId: ctx.tenantId }, data: { deletedAt: new Date() } });
    await registrarAuditoria(tx, ctx.audit, { acao: 'RESERVA_EXCLUIDA', entidade: 'Reserva', entidadeId: id, antes: { status: r.status }, depois: { motivo } });
  });
}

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
  const contratos = criarContratoService(app);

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
        // O cliente procura pela cor (nome interno e chassi não aparecem para ele).
        ...(q.busca ? { cor: { contains: q.busca, mode: 'insensitive' as const } } : {}),
        ...(q.cor ? { cor: { contains: q.cor, mode: 'insensitive' } } : {}),
        ...(q.autonomiaMin ? { autonomiaKm: { gte: q.autonomiaMin } } : {}),
        ...(q.pontoRetiradaId ? { pontoRetiradaId: q.pontoRetiradaId } : {}),
      },
      // Sem IMEI/posição/chassi completo para o cliente.
      select: { id: true, cor: true, autonomiaKm: true, potenciaW: true, bateriaAtual: true, fotos: true, valorDiariaRefCentavos: true, pontoRetirada: { select: { id: true, nome: true, endereco: true, lat: true, lng: true, telefone: true, horario: true } } },
      orderBy: [{ cor: 'asc' }, { bateriaAtual: 'desc' }],
    });
    return Promise.all(
      motos.map(async (m) => ({
        ...motoParaCliente(m),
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
    const lista = await db.reserva.findMany({ where: { tenantId, clienteId: userId, deletedAt: null }, include: { moto: { select: { id: true, cor: true } }, pagamentos: { omit: { gatewayPayload: true } } }, orderBy: { createdAt: 'desc' } });
    return lista.map((r) => ({ ...r, moto: motoParaCliente(r.moto) }));
  });

  app.post('/reservas', { preHandler: cliente, schema: { tags, summary: 'Reservar moto pelo app: pagar e retirar dentro do prazo (reservaAppMinutos), senão a reserva cai', security, body: reservaCreateSchema.omit({ clienteId: true }) } }, async (req, reply) => {
    const ctx = requestContext(req);
    const r = await criarReserva(ctx, { ...req.body, clienteId: ctx.userId }, true);
    await avisarEquipe(ctx.db, app, {
      tenantId: ctx.tenantId,
      tipo: 'LOCACAO_APP',
      motoId: r.motoId,
      mensagem: `Reserva pelo app: ${r.clienteNome} · ${motoEquipe(r.motoNome, r.motoCor)} · plano ${r.planoNome} · ${formatarBRL(r.pagamento.valorCentavos)}. Retirada até ${r.expiraEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}.`,
      dados: { reservaId: r.id, pagamentoId: r.pagamento.id, clienteId: r.clienteId },
      perfis: EQUIPE_RESERVAS,
      link: '/painel/reservas',
      titulo: 'Nova reserva pelo app',
      chaveDedupe: `reserva-app:${r.id}`,
    });
    const { clienteNome: _c, motoNome: _n, motoCor: _k, planoNome: _p, ...reserva } = r;
    return reply.status(201).send(reserva);
  });

  app.post('/reservas/:id/trocar-moto', { preHandler: cliente, schema: { tags, summary: 'Trocar a moto da minha reserva antes de retirar (mesmo plano e mesmo prazo)', security, params: idParamSchema, body: z.object({ motoId: z.string().min(1) }) } }, async (req) => {
    const ctx = requestContext(req);
    const r = await ctx.db.$transaction(async (tx) => {
      const reserva = await tx.reserva.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, clienteId: ctx.userId } });
      if (!reserva) throw new NotFoundError('Reserva');
      if (reserva.status !== 'AGUARDANDO_PAGAMENTO' && reserva.status !== 'CONFIRMADA') throw new BusinessRuleError('Esta reserva não pode mais trocar de moto', 'RESERVA_NAO_ALTERAVEL');
      if (reserva.motoId === req.body.motoId) throw new BusinessRuleError('Esta já é a moto da sua reserva', 'MESMA_MOTO');
      const [nova, tenant] = await Promise.all([
        tx.moto.findFirst({ where: { id: req.body.motoId, tenantId: ctx.tenantId, deletedAt: null } }),
        tx.tenant.findUnique({ where: { id: ctx.tenantId } }),
      ]);
      const cfg = lerConfiguracoesTenant(tenant?.configuracoes);
      if (!nova || !nova.imeiRastreador || !rastreadorOnline(nova.ultimaComunicacaoEm, cfg.rastreadorOnlineHoras)) throw new BusinessRuleError('Essa moto não está disponível agora. Escolha outra.', 'MOTO_INDISPONIVEL');
      const ok = await tx.moto.updateMany({ where: { id: nova.id, tenantId: ctx.tenantId, status: 'DISPONIVEL' }, data: { status: 'RESERVADA' } });
      if (!ok.count) throw new ConflictError('Essa moto acabou de ser reservada. Escolha outra.', 'MOTO_INDISPONIVEL');
      await tx.moto.updateMany({ where: { id: reserva.motoId, tenantId: ctx.tenantId, status: 'RESERVADA' }, data: { status: 'DISPONIVEL' } });
      // O prazo não muda: trocar de moto não estende a reserva.
      const atualizada = await tx.reserva.update({ where: { id: reserva.id, tenantId: ctx.tenantId }, data: { motoId: nova.id } });
      await registrarAuditoria(tx, ctx.audit, { acao: 'RESERVA_MOTO_TROCADA', entidade: 'Reserva', entidadeId: reserva.id, antes: { motoId: reserva.motoId }, depois: { motoId: nova.id } });
      const antiga = await tx.moto.findFirst({ where: { id: reserva.motoId, tenantId: ctx.tenantId }, select: { nome: true, cor: true } });
      const cliente = await tx.user.findFirst({ where: { id: ctx.userId, tenantId: ctx.tenantId }, select: { nome: true } });
      return { atualizada, nova, antiga, cliente };
    });
    await avisarEquipe(ctx.db, app, {
      tenantId: ctx.tenantId,
      tipo: 'LOCACAO_APP',
      motoId: r.nova.id,
      mensagem: `Troca de moto pelo app: ${r.cliente?.nome ?? 'cliente'} trocou ${motoEquipe(r.antiga?.nome ?? null, r.antiga?.cor ?? null)} por ${motoEquipe(r.nova.nome, r.nova.cor)}.`,
      dados: { reservaId: r.atualizada.id, clienteId: ctx.userId },
      perfis: EQUIPE_RESERVAS,
      link: '/painel/reservas',
      titulo: 'Troca de moto na reserva',
    });
    return { ...r.atualizada, moto: { id: r.nova.id, cor: r.nova.cor, nome: rotuloMotoCliente(r.nova.cor) } };
  });

  app.post('/reservas/:id/cancelar', { preHandler: cliente, schema: { tags, summary: 'Arrependimento: cancelar minha reserva antes de retirar a moto (devolução de 100% do que foi pago)', security, params: idParamSchema } }, async (req) => {
    const ctx = requestContext(req);
    const r = await cancelarReserva(ctx, req.params.id, 'Arrependimento do cliente (antes da retirada)', ctx.userId);
    await avisarArrependimento(ctx, app, { reservaId: req.params.id, pagamentoId: r.pagamentoAEstornar });
    return { ...r, devolucao: r.pagamentoAEstornar ? 'Vamos devolver 100% do valor pago pelo mesmo meio de pagamento.' : null };
  });

  app.post('/locacoes/:id/arrependimento', { preHandler: cliente, schema: { tags, summary: 'Arrependimento: cancelar a locação antes de retirar a moto (antes da vistoria de entrega), com devolução de 100%', security, params: idParamSchema } }, async (req) => {
    const ctx = requestContext(req);
    const loc = await ctx.db.locacao.findFirst({ where: { id: req.params.id, tenantId: ctx.tenantId, clienteId: ctx.userId, deletedAt: null } });
    if (!loc) throw new NotFoundError('Locação');
    if (loc.locacaoOrigemId) throw new BusinessRuleError('Para desistir de uma renovação, fale com o atendimento', 'ARREPENDIMENTO_RENOVACAO');
    if (loc.status !== 'PENDENTE_ASSINATURA' && loc.status !== 'PENDENTE_VISTORIA') {
      throw new BusinessRuleError('Você já retirou a moto. Para cancelar agora, fale com o atendimento.', 'ARREPENDIMENTO_FORA_DO_PRAZO');
    }
    const service = new LocacaoService(ctx.db, ctx.tenantId, { contratos, log: req.log });
    const r = await service.cancelar(loc.id, 'Arrependimento do cliente (antes da retirada)', ctx.audit);
    await avisarArrependimento(ctx, app, { locacaoId: loc.id, pagamentoId: r.pagamentosAEstornar[0] ?? null, pagamentoIds: r.pagamentosAEstornar });
    return { ok: true, pagamentosAEstornar: r.pagamentosAEstornar, devolucao: r.pagamentosAEstornar.length ? 'Vamos devolver 100% do valor pago pelo mesmo meio de pagamento.' : null };
  });
};

/** Arrependimento com dinheiro recebido: o financeiro devolve 100% (estorno do cartão ou PIX de volta). */
async function avisarArrependimento(
  ctx: RequestContext,
  app: Parameters<typeof avisarEquipe>[1],
  info: { reservaId?: string; locacaoId?: string; pagamentoId: string | null; pagamentoIds?: string[] },
) {
  const ids = info.pagamentoIds ?? (info.pagamentoId ? [info.pagamentoId] : []);
  const pagos = ids.length ? await ctx.db.pagamento.findMany({ where: { id: { in: ids }, tenantId: ctx.tenantId }, select: { id: true, valorPagoCentavos: true, valorCentavos: true, metodo: true } }) : [];
  const total = pagos.reduce((s, p) => s + (p.valorPagoCentavos ?? p.valorCentavos), 0);
  const cliente = await ctx.db.user.findFirst({ where: { id: ctx.userId, tenantId: ctx.tenantId }, select: { nome: true } });
  await avisarEquipe(ctx.db, app, {
    tenantId: ctx.tenantId,
    tipo: 'LOCACAO_APP',
    severidade: total ? 'CRITICO' : 'INFO',
    mensagem: total
      ? `Arrependimento: ${cliente?.nome ?? 'cliente'} desistiu antes de retirar a moto. Devolver ${formatarBRL(total)} (estornar no Financeiro).`
      : `Arrependimento: ${cliente?.nome ?? 'cliente'} desistiu antes de pagar. Moto liberada.`,
    dados: { ...info, valorADevolverCentavos: total, clienteId: ctx.userId },
    perfis: total ? ['FINANCEIRO', 'ADMIN'] : ['OPERACAO', 'ADMIN'],
    link: total ? '/painel/financeiro' : '/painel/reservas',
    titulo: total ? 'Devolver pagamento (arrependimento)' : 'Reserva cancelada pelo cliente',
  });
}
