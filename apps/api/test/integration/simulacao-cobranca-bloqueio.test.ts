/**
 * Simulação ponta a ponta de bloqueio/desbloqueio de uma moto (identificador do
 * rastreador 5302652) com as formas de pagamento: cadastro pelo painel, bloqueio
 * manual, régua de cobrança (bloqueio automático), trava em movimento e desbloqueio
 * automático por PIX (webhook), cartão, boleto e baixa manual.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pino from 'pino';
import { TarefasAgendadas } from '@/jobs/tarefas';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { auth, closeTestContext, createTestContext, resetDb, seedBase, vin, type TestContext } from '../helpers/app';

const IDENT = '5302652';
const H = 3_600_000;
let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
let tarefas: TarefasAgendadas;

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
  base = await seedBase(ctx);
});

/** Cadastra a moto pela rota do painel, como a equipe faria. */
async function cadastrarMoto() {
  const r = await ctx.app.inject({
    method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken),
    payload: { nome: `Moto ${IDENT}`, imeiRastreador: IDENT, cpfCnpjPagador: '52998224725', chassi: vin(), modelo: 'Volt X3000', marca: 'Mobloc', cor: 'Azul', ano: 2025 },
  });
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as { id: string };
}

/** Locação ATIVA da moto com uma fatura vencendo em `vencimento`. */
async function locar(motoId: string, vencimento: Date) {
  await ctx.prisma.moto.update({ where: { id: motoId }, data: { status: 'LOCADA' } });
  const loc = await ctx.prisma.locacao.create({
    data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId, planoId: base.plano.id, valorCentavos: 24900, dataInicio: new Date(Date.now() - 7 * 86_400_000), dataFim: new Date(Date.now() + 86_400_000), status: 'ATIVA', statusPagamento: 'PENDENTE' },
  });
  const pag = await ctx.prisma.pagamento.create({ data: { tenantId: base.tenant.id, locacaoId: loc.id, tipo: 'RENOVACAO', valorCentavos: 24900, vencimento, metodo: 'PIX' } });
  return { loc, pag };
}

const moto = (id: string) => ctx.prisma.moto.findUniqueOrThrow({ where: { id } });
const parada = () => ctx.tracker.setTelemetry(IDENT, { speedKmh: 0, ignition: false });
const andando = () => ctx.tracker.setTelemetry(IDENT, { speedKmh: 38, ignition: true });
const comandos = () => ctx.tracker.comandosEnviados.map((c) => `${c.block ? 'BLOQUEIO' : 'DESBLOQUEIO'}`);

/** Atraso além da tolerância → régua bloqueia a moto parada. */
async function bloquearPorAtraso(motoId: string) {
  const { pag, loc } = await locar(motoId, new Date(Date.now() - 26 * H));
  parada();
  expect(await tarefas.reguaCobranca()).toMatchObject({ bloqueiosSolicitados: 1 });
  expect(await moto(motoId)).toMatchObject({ bloqueada: true, status: 'BLOQUEADA' });
  return { pag, loc };
}

async function confirmaDesbloqueioAutomatico(motoId: string, locId: string) {
  expect(await moto(motoId)).toMatchObject({ bloqueada: false, status: 'LOCADA' });
  expect(await ctx.prisma.comandoRastreador.findFirst({ where: { motoId, tipo: 'DESBLOQUEIO' } })).toMatchObject({ origem: 'SISTEMA', status: 'ENVIADO' });
  expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locId } })).statusPagamento).toBe('PAGO');
  expect(comandos()).toEqual(['BLOQUEIO', 'DESBLOQUEIO']);
}

describe(`simulação: moto ${IDENT}`, () => {
  it('cadastro pelo painel e telemetria do rastreador', async () => {
    const { id } = await cadastrarMoto();
    parada();
    const t = await ctx.app.inject({ url: `/api/v1/motos/${id}/telemetria`, headers: auth(base.adminToken) });
    expect(t.statusCode, t.body).toBe(200);
    expect(t.json()).toMatchObject({ imei: IDENT, speedKmh: 0, ignition: false });
  });

  it('bloqueio e desbloqueio manuais pelo painel (moto parada), com auditoria', async () => {
    const { id } = await cadastrarMoto();
    parada();
    const b = await ctx.app.inject({ method: 'POST', url: `/api/v1/motos/${id}/bloqueio`, headers: auth(base.adminToken), payload: { bloquear: true, motivo: 'Teste de bloqueio manual' } });
    expect(b.statusCode, b.body).toBe(200);
    expect(await moto(id)).toMatchObject({ bloqueada: true });
    const d = await ctx.app.inject({ method: 'POST', url: `/api/v1/motos/${id}/bloqueio`, headers: auth(base.adminToken), payload: { bloquear: false, motivo: 'Teste de desbloqueio manual' } });
    expect(d.statusCode, d.body).toBe(200);
    expect(await moto(id)).toMatchObject({ bloqueada: false });
    expect(comandos()).toEqual(['BLOQUEIO', 'DESBLOQUEIO']);
    expect(await ctx.prisma.comandoRastreador.count({ where: { motoId: id, origem: 'USUARIO' } })).toBe(2);
    expect(await ctx.prisma.auditLog.count({ where: { entidadeId: id } })).toBeGreaterThanOrEqual(2);
  });

  it('bloqueio manual com a moto andando: não corta, agenda e alerta a central', async () => {
    const { id } = await cadastrarMoto();
    andando();
    const b = await ctx.app.inject({ method: 'POST', url: `/api/v1/motos/${id}/bloqueio`, headers: auth(base.adminToken), payload: { bloquear: true, motivo: 'Teste em movimento' } });
    expect(b.statusCode).toBe(409);
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
    expect(await ctx.prisma.comandoRastreador.count({ where: { motoId: id, status: 'AGENDADO' } })).toBe(1);
    parada();
    expect(await tarefas.reprocessarBloqueiosAgendados()).toMatchObject({ enviados: 1 });
    expect(await moto(id)).toMatchObject({ bloqueada: true });
  });

  it('pagamento em dia: lembrete, nenhum bloqueio', async () => {
    const { id } = await cadastrarMoto();
    await locar(id, new Date(Date.now() + 2.5 * 86_400_000));
    parada();
    expect(await tarefas.reguaCobranca()).toMatchObject({ lembretes: 1, bloqueiosSolicitados: 0 });
    expect(await moto(id)).toMatchObject({ bloqueada: false });
  });

  it('atraso dentro da tolerância: ATRASADO e aviso, sem bloqueio', async () => {
    const { id } = await cadastrarMoto();
    await locar(id, new Date(Date.now() - 2 * H));
    parada();
    expect(await tarefas.reguaCobranca()).toMatchObject({ atrasados: 1, bloqueiosSolicitados: 0 });
    expect(await moto(id)).toMatchObject({ bloqueada: false });
  });

  it('atraso + PIX pago (webhook do gateway) → desbloqueio automático', async () => {
    const { id } = await cadastrarMoto();
    const { pag, loc } = await bloquearPorAtraso(id);
    const c = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'PIX' } });
    expect(c.statusCode, c.body).toBe(200);
    expect(await moto(id)).toMatchObject({ bloqueada: true }); // PIX gerado ainda não paga
    const charge = (await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pag.id } })).gatewayChargeId!;
    const wh = await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/pagamentos', headers: { authorization: ctx.payment.authHeader() }, payload: ctx.payment.webhookPagamento(charge) });
    expect(wh.json().resultado).toBe('CONFIRMADO');
    await confirmaDesbloqueioAutomatico(id, loc.id);
  });

  it('atraso + cartão aprovado no app → desbloqueio automático na hora', async () => {
    const { id } = await cadastrarMoto();
    const { pag, loc } = await bloquearPorAtraso(id);
    const c = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'CARTAO', cardToken: 'tok_4111' } });
    expect(c.json().status).toBe('PAGO');
    await confirmaDesbloqueioAutomatico(id, loc.id);
  });

  it('atraso + cartão recusado → moto continua bloqueada', async () => {
    const { id } = await cadastrarMoto();
    const { pag } = await bloquearPorAtraso(id);
    const c = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'CARTAO', cardToken: 'tok_0002' } });
    expect(c.statusCode).toBe(422);
    expect(await moto(id)).toMatchObject({ bloqueada: true });
    expect(comandos()).toEqual(['BLOQUEIO']);
  });

  it('boleto não é mais aceito; atraso + PIX pago (webhook) → desbloqueio automático', async () => {
    const { id } = await cadastrarMoto();
    const { pag, loc } = await bloquearPorAtraso(id);
    const boleto = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'BOLETO' } });
    expect(boleto.statusCode).toBe(400);
    const c = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'PIX' } });
    expect(c.statusCode, c.body).toBe(200);
    const charge = (await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pag.id } })).gatewayChargeId!;
    await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/pagamentos', headers: { authorization: ctx.payment.authHeader() }, payload: ctx.payment.webhookPagamento(charge) });
    await confirmaDesbloqueioAutomatico(id, loc.id);
  });

  it('atraso + baixa manual no painel (dinheiro no balcão) → desbloqueio automático', async () => {
    const { id } = await cadastrarMoto();
    const { pag, loc } = await bloquearPorAtraso(id);
    const r = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/baixa-manual`, headers: auth(base.tokenPara('FINANCEIRO')), payload: { metodo: 'DINHEIRO', observacao: 'Pago no balcão' } });
    expect(r.statusCode, r.body).toBe(200);
    await confirmaDesbloqueioAutomatico(id, loc.id);
  });

  it('bloqueio manual da equipe NÃO é desfeito pelo pagamento', async () => {
    const { id } = await cadastrarMoto();
    const { pag } = await locar(id, new Date(Date.now() - 2 * H));
    parada();
    await ctx.app.inject({ method: 'POST', url: `/api/v1/motos/${id}/bloqueio`, headers: auth(base.adminToken), payload: { bloquear: true, motivo: 'Suspeita de fraude' } });
    await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/baixa-manual`, headers: auth(base.adminToken), payload: { metodo: 'PIX', observacao: 'PIX direto na conta' } });
    expect(await moto(id)).toMatchObject({ bloqueada: true });
    expect(comandos()).toEqual(['BLOQUEIO']);
  });

  it('atraso com a moto andando: agenda; pagamento antes de parar cancela o bloqueio', async () => {
    const { id } = await cadastrarMoto();
    const { pag } = await locar(id, new Date(Date.now() - 30 * H));
    andando();
    expect(await tarefas.reguaCobranca()).toMatchObject({ bloqueiosAgendados: 1 });
    await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/cobrar`, headers: auth(base.clienteToken), payload: { metodo: 'CARTAO', cardToken: 'tok_4111' } });
    parada();
    expect(await tarefas.reprocessarBloqueiosAgendados()).toMatchObject({ tentados: 0 });
    expect(await moto(id)).toMatchObject({ bloqueada: false });
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
  });

  it('rastreador offline: não bloqueia às cegas; agenda e bloqueia quando volta parado', async () => {
    const { id } = await cadastrarMoto();
    await locar(id, new Date(Date.now() - 26 * H));
    parada();
    ctx.tracker.setOffline(IDENT);
    expect(await tarefas.reguaCobranca()).toMatchObject({ bloqueiosAgendados: 1 });
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
    expect(await moto(id)).toMatchObject({ bloqueada: false });
    ctx.tracker.setOffline(IDENT, false);
    expect(await tarefas.reprocessarBloqueiosAgendados()).toMatchObject({ enviados: 1 });
    expect(await moto(id)).toMatchObject({ bloqueada: true });
  });
});
