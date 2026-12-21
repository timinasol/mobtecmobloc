import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pino from 'pino';
import { Role } from '@mobloc/shared';
import { TarefasAgendadas } from '@/jobs/tarefas';
import { criarMaquininhaService } from '@/modules/maquininha/routes';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

/** Cielo Order Manager falso (sandbox): guarda os pedidos e aceita transações simuladas. */
const CRED = { clientId: 'client-teste', accessToken: 'token-teste', merchantId: 'merchant-teste' };
interface Pedido { id: string; body: Record<string, unknown>; transactions: Array<Record<string, unknown>> }
const pedidos = new Map<string, Pedido>();
let seq = 0;
const log = pino({ level: 'silent' });
const json = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.host !== 'api.cielo.com.br' || !url.pathname.startsWith('/sandbox-lio/order-management/v1/orders')) return json(599, {});
  const h = new Headers(init?.headers);
  if (h.get('client-id') !== CRED.clientId || h.get('access-token') !== CRED.accessToken || h.get('merchant-id') !== CRED.merchantId) return json(401, { message: 'Unauthorized' });
  const [, id, sub] = url.pathname.replace('/sandbox-lio/order-management/v1/orders', '').split('/');
  const metodo = init?.method ?? 'GET';
  if (!id && metodo === 'POST') {
    const novo = { id: `pedido-${++seq}`, body: JSON.parse(String(init?.body)) as Record<string, unknown>, transactions: [] };
    pedidos.set(novo.id, novo);
    return json(201, { id: novo.id });
  }
  const p = id ? pedidos.get(id) : undefined;
  if (!p) return json(404, { message: 'Order not found' });
  if (metodo === 'GET') return json(200, { id: p.id, ...p.body, status: p.transactions.length ? 'PAID' : 'ENTERED', transactions: p.transactions });
  if (metodo === 'DELETE') {
    pedidos.delete(p.id);
    return json(204, null);
  }
  if (metodo === 'POST' && sub === 'transactions') {
    p.transactions.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return json(201, { id: `tx-${p.transactions.length}` });
  }
  return json(599, {});
};

/** O cliente pagou no terminal (como a Cielo devolve no GET /orders/{id}). */
function pagarNoTerminal(pedidoId: string, valorCentavos: number, campos: Record<string, unknown>) {
  pedidos.get(pedidoId)!.transactions.push({
    status: 'CONFIRMED', transaction_type: 'PAYMENT', amount: valorCentavos, number: '654321', authorization_code: 'A1B2C3', terminal_number: '1234567-8', ...campos,
  });
}

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const api = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

async function configurarCielo() {
  const r = await api('PUT', '/admin/integracoes/cielo', base.adminToken, {
    ativo: true,
    valores: { ...CRED, ambiente: 'sandbox', terminais: 'Balcão=1234567-8; Loja 2=7654321-0', parcelamento: 'loja' },
  });
  expect(r.statusCode, r.body).toBe(200);
}

async function faturaAberta() {
  const moto = await criarMoto(ctx, base.tenant.id);
  const loc = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
  expect(loc.statusCode, loc.body).toBe(201);
  return (loc.json() as { pagamentos: Array<{ id: string; valorCentavos: number }> }).pagamentos[0]!;
}

beforeAll(async () => { ctx = await createTestContext({ integracoesFetch: fakeFetch }); });
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  base = await seedBase(ctx);
  pedidos.clear();
});

describe('maquininha Cielo Smart no balcão', () => {
  it('sem integração: config inativa e cobrar é recusado', async () => {
    const fin = base.tokenPara(Role.FINANCEIRO);
    expect((await api('GET', '/maquininha/config', fin)).json()).toEqual({ ativa: false, sandbox: false, terminais: [] });
    const pag = await faturaAberta();
    const r = await api('POST', '/maquininha/cobrancas', fin, { pagamentoId: pag.id, valorCentavos: pag.valorCentavos });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('MAQUININHA_NAO_CONFIGURADA');
  });

  it('testa a conexão: credencial errada é recusada', async () => {
    const ok = await api('POST', '/admin/integracoes/cielo/testar', base.adminToken, { valores: { ...CRED, ambiente: 'sandbox' } });
    expect(ok.json()).toMatchObject({ ok: true });
    const ruim = await api('POST', '/admin/integracoes/cielo/testar', base.adminToken, { valores: { ...CRED, accessToken: 'errado', ambiente: 'sandbox' } });
    expect(ruim.json()).toMatchObject({ ok: false });
  });

  it('crédito parcelado no terminal escolhido: pago na maquininha dá a baixa sozinho', async () => {
    await configurarCielo();
    const fin = base.tokenPara(Role.FINANCEIRO);
    expect((await api('GET', '/maquininha/config', fin)).json()).toEqual({
      ativa: true, sandbox: true, terminais: [{ nome: 'Balcão', numero: '1234567-8' }, { nome: 'Loja 2', numero: '7654321-0' }],
    });
    const pag = await faturaAberta();

    const envio = await api('POST', '/maquininha/cobrancas', fin, { pagamentoId: pag.id, valorCentavos: pag.valorCentavos, forma: 'CREDITO', parcelas: 3, terminal: '1234567-8' });
    expect(envio.statusCode, envio.body).toBe(201);
    const c = envio.json() as { id: string; pedidoId: string; status: string };
    expect(c.status).toBe('AGUARDANDO');
    const pedido = pedidos.get(c.pedidoId)!;
    expect(pedido.body).toMatchObject({ status: 'ENTERED', price: pag.valorCentavos, remaining: pag.valorCentavos, payment_code: 'CREDITO_PARCELADO_LOJA', installments: 3, terminal_number: '1234567-8' });

    // Segunda cobrança enquanto a primeira espera é recusada.
    const outra = await api('POST', '/maquininha/cobrancas', fin, { pagamentoId: pag.id, valorCentavos: 100 });
    expect(outra.json().error.code).toBe('MAQUININHA_EM_ANDAMENTO');

    // Ainda não pagou.
    expect((await api('GET', `/maquininha/cobrancas/${c.id}`, fin)).json()).toMatchObject({ status: 'AGUARDANDO', pagamentoStatus: 'PENDENTE' });

    pagarNoTerminal(c.pedidoId, pag.valorCentavos, {
      card: { brand: 'MASTERCARD', mask: '******1234' },
      payment_fields: { primary_product_name: 'CREDITO', secondary_product_name: 'PARCELADO LOJA', number_of_quotas: '3' },
    });
    // A notificação da Cielo só dispara a consulta (não confia no corpo).
    const wh = await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/cielo', payload: { id: 'qualquer', order_id: c.pedidoId } });
    expect(wh.statusCode).toBe(200);

    const depois = (await api('GET', `/maquininha/cobrancas/${c.id}`, fin)).json();
    expect(depois).toMatchObject({ status: 'PAGA', formaPaga: 'CREDITO', parcelasPagas: 3, bandeira: 'Mastercard', cartaoFinal: '1234', nsu: '654321', pagamentoStatus: 'PAGO' });
    const p = await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pag.id }, include: { partes: true } });
    expect(p).toMatchObject({ status: 'PAGO', valorPagoCentavos: pag.valorCentavos });
    expect(p.partes).toEqual([expect.objectContaining({ metodo: 'CARTAO', tipoCartao: 'CREDITO', parcelas: 3, bandeira: 'Mastercard' })]);
    expect(await ctx.prisma.auditLog.count({ where: { acao: { in: ['MAQUININHA_COBRANCA_ENVIADA', 'MAQUININHA_PAGA', 'PAGAMENTO_BAIXA_MANUAL'] }, entidadeId: pag.id } })).toBe(3);

    // Webhook repetido não faz nada de novo.
    await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/cielo', payload: { id: c.pedidoId } });
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'PAGAMENTO_BAIXA_MANUAL', entidadeId: pag.id } })).toBe(1);
  });

  it('parte na maquininha (PIX simulado) + dinheiro: a equipe confirma no Receber', async () => {
    await configurarCielo();
    const fin = base.tokenPara(Role.FINANCEIRO);
    const pag = await faturaAberta();
    const pix = 5000;

    expect((await api('POST', '/maquininha/cobrancas', fin, { pagamentoId: pag.id, valorCentavos: pag.valorCentavos + 1 })).json().error.code).toBe('MAQUININHA_VALOR_EXCEDE');

    const c = (await api('POST', '/maquininha/cobrancas', fin, { pagamentoId: pag.id, valorCentavos: pix, forma: 'PIX' })).json() as { id: string; pedidoId: string };
    expect(pedidos.get(c.pedidoId)!.body).toMatchObject({ payment_code: 'PIX', price: pix });
    const sim = await api('POST', `/maquininha/cobrancas/${c.id}/simular`, fin);
    expect(sim.statusCode, sim.body).toBe(200);
    // Só uma parte: fica paga, sem baixa automática.
    expect(sim.json()).toMatchObject({ status: 'PAGA', formaPaga: 'PIX', baixadaEm: null, pagamentoStatus: 'PENDENTE' });
    expect((await api('GET', `/maquininha/cobrancas?pagamentoId=${pag.id}`, fin)).json()).toHaveLength(1);

    const r = await api('POST', `/pagamentos/${pag.id}/baixa-manual`, fin, {
      partes: [{ metodo: 'PIX', valorCentavos: pix, autorizacao: 'NSU 1 · Aut 1' }, { metodo: 'DINHEIRO', valorCentavos: pag.valorCentavos - pix }],
    });
    expect(r.statusCode, r.body).toBe(200);
    // A rotina marca a cobrança como usada e não tenta de novo.
    const rotina = await ctx.app.inject({ method: 'GET', url: `/api/v1/maquininha/cobrancas/${c.id}`, headers: auth(fin) });
    expect(rotina.json()).toMatchObject({ status: 'PAGA', pagamentoStatus: 'PAGO' });
    expect((await ctx.prisma.cobrancaMaquininha.findUniqueOrThrow({ where: { id: c.id } })).baixadaEm).not.toBeNull();
  });

  it('tirar da maquininha antes de pagar cancela o pedido na Cielo', async () => {
    await configurarCielo();
    const fin = base.tokenPara(Role.FINANCEIRO);
    const pag = await faturaAberta();
    const c = (await api('POST', '/maquininha/cobrancas', fin, { pagamentoId: pag.id, valorCentavos: pag.valorCentavos })).json() as { id: string; pedidoId: string };
    expect(pedidos.get(c.pedidoId)!.body.payment_code).toBeUndefined();

    const r = await api('DELETE', `/maquininha/cobrancas/${c.id}`, fin);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ status: 'CANCELADA' });
    expect(pedidos.has(c.pedidoId)).toBe(false);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'MAQUININHA_COBRANCA_CANCELADA' } })).toBe(1);

    // Já pago: não cancela.
    const d = (await api('POST', '/maquininha/cobrancas', fin, { pagamentoId: pag.id, valorCentavos: 1000, forma: 'DEBITO' })).json() as { id: string; pedidoId: string };
    pagarNoTerminal(d.pedidoId, 1000, { paymentFields: { primaryProductName: 'DEBITO' }, card: { brand: 'VISA', mask: '******9999' } });
    expect((await api('DELETE', `/maquininha/cobrancas/${d.id}`, fin)).json().error.code).toBe('MAQUININHA_JA_PAGA');
  });

  it('rotina: confere as pendentes e expira as paradas há mais de 1 hora', async () => {
    await configurarCielo();
    const fin = base.tokenPara(Role.FINANCEIRO);
    const pag = await faturaAberta();
    const c = (await api('POST', '/maquininha/cobrancas', fin, { pagamentoId: pag.id, valorCentavos: pag.valorCentavos })).json() as { id: string; pedidoId: string };

    const tarefas = new TarefasAgendadas({ prisma: ctx.prisma, notifier: ctx.app.notifier, bloqueio: new BloqueioService(ctx.prisma, ctx.tracker, log, { blockMaxSpeedKmh: 5, notifier: ctx.app.notifier, events: ctx.events }), events: ctx.events, log, maquininha: criarMaquininhaService(ctx.app) });
    expect(await tarefas.sincronizarMaquininhas(new Date())).toMatchObject({ verificadas: 1, expiradas: 0 });
    expect(await tarefas.sincronizarMaquininhas(new Date(Date.now() + 61 * 60_000))).toMatchObject({ expiradas: 1 });
    expect(pedidos.has(c.pedidoId)).toBe(false);
    expect((await ctx.prisma.cobrancaMaquininha.findUniqueOrThrow({ where: { id: c.id } })).status).toBe('EXPIRADA');
  });

  it('quem não recebe pagamentos não manda para a maquininha', async () => {
    await configurarCielo();
    const pag = await faturaAberta();
    const r = await api('POST', '/maquininha/cobrancas', base.tokenPara(Role.VISTORIADOR), { pagamentoId: pag.id, valorCentavos: 100 });
    expect(r.statusCode).toBe(403);
  });
});
