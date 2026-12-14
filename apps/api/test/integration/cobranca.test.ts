import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import { TarefasAgendadas } from '@/jobs/tarefas';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
let tarefas: TarefasAgendadas;
const H = 3_600_000;

beforeAll(async () => {
  ctx = await createTestContext();
  const log = pino({ level: 'silent' });
  const bloqueio = new BloqueioService(ctx.prisma, ctx.tracker, log, { blockMaxSpeedKmh: 5, notifier: ctx.app.notifier, events: ctx.events });
  tarefas = new TarefasAgendadas({ prisma: ctx.prisma, notifier: ctx.app.notifier, bloqueio, events: ctx.events, log });
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  ctx.enviados.length = 0;
  base = await seedBase(ctx);
});

/** Locação ATIVA com um pagamento vencendo em `vencimento`. */
async function locacaoComFatura(vencimento: Date) {
  const moto = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
  const loc = await ctx.prisma.locacao.create({
    data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, valorCentavos: 24900, dataInicio: new Date(Date.now() - 7 * 86_400_000), dataFim: new Date(Date.now() + 86_400_000), status: 'ATIVA', statusPagamento: 'PENDENTE' },
  });
  const pag = await ctx.prisma.pagamento.create({ data: { tenantId: base.tenant.id, locacaoId: loc.id, tipo: 'RENOVACAO', valorCentavos: 24900, vencimento, metodo: 'PIX' } });
  return { moto, loc, pag };
}

describe('régua de cobrança e bloqueio por inadimplência', () => {
  it('envia lembrete D-2 uma única vez', async () => {
    await locacaoComFatura(new Date(Date.now() + 2.5 * 86_400_000));
    expect((await tarefas.reguaCobranca()).lembretes).toBe(1);
    expect((await tarefas.reguaCobranca()).lembretes).toBe(0);
    expect(ctx.enviados.some((e) => e.titulo.includes('vence em 2 dia'))).toBe(true);
  });

  it('no vencimento: marca ATRASADO e notifica, sem bloquear ainda (tolerância)', async () => {
    const { pag, loc, moto } = await locacaoComFatura(new Date(Date.now() - 2 * H));
    const r = await tarefas.reguaCobranca();
    expect(r).toMatchObject({ atrasados: 1, bloqueiosSolicitados: 0 });
    expect((await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pag.id } })).status).toBe('ATRASADO');
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: loc.id } })).statusPagamento).toBe('ATRASADO');
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(false);
  });

  it('após a tolerância com moto parada: bloqueio automático (SISTEMA) + alerta', async () => {
    const { moto } = await locacaoComFatura(new Date(Date.now() - 25 * H));
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 0, ignition: false });
    const r = await tarefas.reguaCobranca();
    expect(r).toMatchObject({ bloqueiosSolicitados: 1, bloqueiosAgendados: 0 });
    const m = await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } });
    expect(m).toMatchObject({ bloqueada: true, status: 'BLOQUEADA' });
    expect(await ctx.prisma.comandoRastreador.findFirst({ where: { motoId: moto.id } })).toMatchObject({ origem: 'SISTEMA', status: 'ENVIADO', usuarioId: null });
    expect(await ctx.prisma.alerta.count({ where: { motoId: moto.id, tipo: 'INADIMPLENCIA' } })).toBe(1);
    // Rodar de novo não duplica comando.
    await tarefas.reguaCobranca();
    expect(await ctx.prisma.comandoRastreador.count({ where: { motoId: moto.id } })).toBe(1);
  });

  it('em movimento: AGENDA, alerta a central e reprocessa quando a moto para', async () => {
    const { moto } = await locacaoComFatura(new Date(Date.now() - 30 * H));
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 40, ignition: true });
    expect(await tarefas.reguaCobranca()).toMatchObject({ bloqueiosAgendados: 1 });
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
    expect(await ctx.prisma.alerta.count({ where: { motoId: moto.id, tipo: 'BLOQUEIO_PENDENTE', resolvido: false } })).toBe(1);

    // Ainda andando: continua agendado.
    expect(await tarefas.reprocessarBloqueiosAgendados()).toMatchObject({ tentados: 1, aindaEmMovimento: 1 });
    // Parou: bloqueia e resolve o alerta.
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 0, ignition: false });
    expect(await tarefas.reprocessarBloqueiosAgendados()).toMatchObject({ enviados: 1 });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(true);
    expect(await ctx.prisma.alerta.count({ where: { motoId: moto.id, tipo: 'BLOQUEIO_PENDENTE', resolvido: false } })).toBe(0);
  });

  it('pagamento confirmado (webhook) → desbloqueio automático', async () => {
    const { moto, pag, loc } = await locacaoComFatura(new Date(Date.now() - 26 * H));
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 0, ignition: false });
    await tarefas.reguaCobranca();
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(true);

    const cobr = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'PIX' } });
    expect(cobr.statusCode).toBe(200);
    const chargeId = (await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pag.id } })).gatewayChargeId!;
    const wh = await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/pagamentos', headers: { authorization: ctx.payment.authHeader() }, payload: ctx.payment.webhookPagamento(chargeId) });
    expect(wh.json().resultado).toBe('CONFIRMADO');

    const m = await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } });
    expect(m).toMatchObject({ bloqueada: false, status: 'LOCADA' });
    expect(await ctx.prisma.comandoRastreador.findFirst({ where: { motoId: moto.id, tipo: 'DESBLOQUEIO' } })).toMatchObject({ origem: 'SISTEMA', status: 'ENVIADO' });
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: loc.id } })).statusPagamento).toBe('PAGO');
    expect(await ctx.prisma.alerta.count({ where: { motoId: moto.id, resolvido: false } })).toBe(0);
  });

  it('bloqueio MANUAL não é desfeito automaticamente pelo pagamento', async () => {
    const { moto, pag } = await locacaoComFatura(new Date(Date.now() - 2 * H));
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 0, ignition: false });
    await ctx.app.inject({ method: 'POST', url: `/api/v1/motos/${moto.id}/bloqueio`, headers: auth(base.adminToken), payload: { bloquear: true, motivo: 'Suspeita de fraude' } });
    await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/baixa-manual`, headers: auth(base.adminToken), payload: { metodo: 'DINHEIRO', observacao: 'Pago no balcão' } });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(true);
  });

  it('pagamento antes do envio cancela o bloqueio agendado', async () => {
    const { moto, pag } = await locacaoComFatura(new Date(Date.now() - 30 * H));
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 40, ignition: true });
    await tarefas.reguaCobranca();
    await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/baixa-manual`, headers: auth(base.tokenPara('FINANCEIRO')), payload: { metodo: 'PIX', observacao: 'PIX direto na conta' } });
    expect(await ctx.prisma.comandoRastreador.count({ where: { motoId: moto.id, status: 'AGENDADO' } })).toBe(0);
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 0, ignition: false });
    expect(await tarefas.reprocessarBloqueiosAgendados()).toMatchObject({ tentados: 0 });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(false);
  });

  it('locação ATIVA vencida vira VENCIDA e reserva não paga expira liberando a moto', async () => {
    const moto = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    const loc = await ctx.prisma.locacao.create({ data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, valorCentavos: 1, dataInicio: new Date(Date.now() - 8 * 86_400_000), dataFim: new Date(Date.now() - H), status: 'ATIVA' } });
    expect((await tarefas.atualizarVencimentos()).venceu).toBe(1);
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: loc.id } })).status).toBe('VENCIDA');

    const livre = await criarMoto(ctx, base.tenant.id);
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/me/reservas', headers: auth(base.clienteToken), payload: { motoId: livre.id, planoId: base.plano.id } });
    expect(res.statusCode).toBe(201);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: livre.id } })).status).toBe('RESERVADA');
    expect((await tarefas.expirarReservas(new Date(Date.now() + 31 * 60_000))).expiradas).toBe(1);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: livre.id } })).status).toBe('DISPONIVEL');
  });
});

describe('pagamentos', () => {
  async function faturaAberta() {
    const { pag } = await locacaoComFatura(new Date(Date.now() + 86_400_000));
    return pag;
  }

  it('cartão aprovado confirma na hora e salva o cartão', async () => {
    const pag = await faturaAberta();
    const r = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'CARTAO', cardToken: 'token_4111', salvarCartao: true } });
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe('PAGO');
    const cartoes = (await ctx.app.inject({ url: '/api/v1/me/cartoes', headers: auth(base.clienteToken) })).json();
    expect(cartoes).toHaveLength(1);
  });

  it('cartão recusado → 422 PAGAMENTO_RECUSADO e fatura segue aberta', async () => {
    const pag = await faturaAberta();
    const r = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'CARTAO', cardToken: 'tok_0002' } });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('PAGAMENTO_RECUSADO');
    expect((await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pag.id } })).status).toBe('PENDENTE');
  });

  it('cliente não cobra fatura de outro cliente', async () => {
    const pag = await faturaAberta();
    const outro = await ctx.prisma.user.create({ data: { tenantId: base.tenant.id, nome: 'X', email: 'x@x.com', senhaHash: 'x', role: 'CLIENTE', cpf: '11144477735' } });
    const tk = ctx.app.jwt.sign({ sub: outro.id, tenantId: base.tenant.id, role: 'CLIENTE', nome: 'X' });
    expect((await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(tk), payload: { metodo: 'PIX' } })).statusCode).toBe(404);
  });

  it('sem gateway real em produção, informa pagamentoOnline=false e recusa gerar cobrança simulada', async () => {
    const pag = await faturaAberta();
    const cfg = await ctx.app.inject({ url: '/api/v1/pagamentos/config-publica', headers: auth(base.clienteToken) });
    expect(cfg.json()).toMatchObject({ provider: 'mock', pagamentoOnline: true }); // ambiente de teste
    const spy = vi.spyOn(ctx.app.integracoes, 'pagarmePublicKey').mockResolvedValue({ provider: 'mock', publicKey: null, pagamentoOnline: false });
    try {
      expect((await ctx.app.inject({ url: '/api/v1/pagamentos/config-publica', headers: auth(base.clienteToken) })).json().pagamentoOnline).toBe(false);
      for (const token of [base.clienteToken, base.tokenPara('FINANCEIRO')]) {
        const r = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(token), payload: { metodo: 'PIX' } });
        expect(r.statusCode).toBe(422);
        expect(r.json().error.code).toBe('PAGAMENTO_ONLINE_INDISPONIVEL');
      }
      expect((await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pag.id } })).pixQrCode).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('estorno de pagamento pago (auditado) e webhook sem autenticação é recusado', async () => {
    const pag = await faturaAberta();
    await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'CARTAO', cardToken: 'tok_4111' } });
    const est = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/estorno`, headers: auth(base.tokenPara('FINANCEIRO')), payload: { motivo: 'Cobrança em duplicidade' } });
    expect(est.statusCode).toBe(200);
    expect(est.json().status).toBe('ESTORNADO');
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'PAGAMENTO_ESTORNADO', entidadeId: pag.id } })).toBe(1);
    expect((await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/pagamentos', payload: { id: 'x', type: 'charge.paid', data: {} } })).statusCode).toBe(401);
  });

  it('atendimento não pode estornar; exportação CSV para ERP', async () => {
    const pag = await faturaAberta();
    expect((await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/estorno`, headers: auth(base.tokenPara('ATENDIMENTO')), payload: { motivo: 'teste' } })).statusCode).toBe(403);
    const csv = await ctx.app.inject({ url: '/api/v1/pagamentos/exportar', headers: auth(base.adminToken) });
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.split('\n')).toHaveLength(2);
  });
});
