import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, multipart, PNG_BUF, resetDb, seedBase, type TestContext } from '../helpers/app';

/** Link de Pagamento Cielo falso: token, criação do link, pagamentos e exclusão. */
const CRED = { clientId: 'link-client', clientSecret: 'link-secret' };
const links = new Map<string, { body: Record<string, unknown>; status: string | null; excluido: boolean }>();
let seq = 0;
const json = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.host !== 'cieloecommerce.cielo.com.br') return json(599, {});
  const h = new Headers(init?.headers);
  if (url.pathname === '/api/public/v2/token') {
    const ok = h.get('authorization') === `Basic ${Buffer.from(`${CRED.clientId}:${CRED.clientSecret}`).toString('base64')}` && String(init?.body) === 'grant_type=client_credentials';
    return ok ? json(201, { access_token: 'tok-1', token_type: 'bearer', expires_in: 1200 }) : json(400, { error: 'invalid_client' });
  }
  if (h.get('authorization') !== 'Bearer tok-1') return json(401, {});
  const [, , , , recurso, id, sub] = url.pathname.split('/'); // /api/public/v1/products/{id}/payments
  if (recurso !== 'products') return json(599, {});
  const metodo = init?.method ?? 'GET';
  if (!id && metodo === 'POST') {
    const novoId = `link-${++seq}`;
    links.set(novoId, { body: JSON.parse(String(init?.body)) as Record<string, unknown>, status: null, excluido: false });
    return json(201, { id: novoId, shortUrl: `https://cielolink.com.br/${novoId}` });
  }
  const l = id ? links.get(id) : undefined;
  if (!l) return json(404, {});
  if (metodo === 'DELETE') {
    l.excluido = true;
    return json(204, null);
  }
  if (sub === 'payments') {
    return json(200, { orders: l.status ? [{ orderNumber: 'P1', payment: { price: l.body.price, numberOfPayments: 1, status: l.status } }] : [] });
  }
  return json(599, {});
};

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const api = (method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

beforeAll(async () => { ctx = await createTestContext({ integracoesFetch: fakeFetch }); });
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  links.clear();
  base = await seedBase(ctx);
});

async function reservarPeloApp(planoId = base.plano.id) {
  const moto = await criarMoto(ctx, base.tenant.id);
  const r = await api('POST', '/me/reservas', base.clienteToken, { motoId: moto.id, planoId });
  expect(r.statusCode, r.body).toBe(201);
  const reserva = await ctx.prisma.reserva.findFirstOrThrow({ where: { id: (r.json() as { id: string }).id }, include: { pagamentos: true } });
  return { moto, reserva, pagamento: reserva.pagamentos[0]! };
}

describe('planos de convênio (hóspedes do hotel)', () => {
  it('ficam escondidos até o código da recepção; o código vale uma vez; a equipe também libera', async () => {
    const admin = base.adminToken;
    const conv = (await api('POST', '/convenios', admin, { nome: 'Palace Hotel' })).json() as { id: string };
    const plano = await api('POST', '/planos', admin, { nome: 'Palace 4h', tipo: 'PERSONALIZADO', duracaoDias: 1, duracaoHoras: 4, valorCentavos: 6000, convenioId: conv.id });
    expect(plano.statusCode, plano.body).toBe(201);
    const planoId = (plano.json() as { id: string }).id;

    const antes = (await api('GET', '/planos', base.clienteToken)).json() as Array<{ id: string }>;
    expect(antes.map((p) => p.id)).not.toContain(planoId);
    const moto = await criarMoto(ctx, base.tenant.id);
    expect((await api('POST', '/me/reservas', base.clienteToken, { motoId: moto.id, planoId })).statusCode).toBe(404);

    const checkout = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const codigos = (await api('POST', `/convenios/${conv.id}/codigos`, admin, { validoAte: checkout, referencia: 'Quarto 204', quantidade: 1 })).json() as Array<{ codigo: string }>;
    expect(codigos[0]!.codigo).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const usar = await api('POST', '/me/convenios/codigo', base.clienteToken, { codigo: codigos[0]!.codigo.toLowerCase().replace('-', ' ') });
    expect(usar.statusCode, usar.body).toBe(200);
    expect((usar.json() as { convenio: { nome: string } }).convenio.nome).toBe('Palace Hotel');
    const depois = (await api('GET', '/planos', base.clienteToken)).json() as Array<{ id: string }>;
    expect(depois.map((p) => p.id)).toContain(planoId);

    // Uso único: outro cliente não reaproveita.
    const outro = await ctx.prisma.user.create({ data: { tenantId: base.tenant.id, nome: 'Outro', email: 'outro@teste.com', senhaHash: 'x', role: Role.CLIENTE } });
    const tokenOutro = ctx.app.jwt.sign({ sub: outro.id, tenantId: base.tenant.id, role: Role.CLIENTE, nome: 'Outro' });
    expect((await api('POST', '/me/convenios/codigo', tokenOutro, { codigo: codigos[0]!.codigo })).json().error.code).toBe('CODIGO_USADO');

    // Liberação manual pela equipe (balcão) e revogação.
    const lib = await api('POST', '/convenios/acessos', base.tokenPara(Role.OPERACAO), { clienteId: outro.id, convenioId: conv.id, validoAte: checkout });
    expect(lib.statusCode, lib.body).toBe(201);
    expect(((await api('GET', '/planos', tokenOutro)).json() as Array<{ id: string }>).map((p) => p.id)).toContain(planoId);
    await api('POST', `/convenios/acessos/${(lib.json() as { id: string }).id}/revogar`, base.tokenPara(Role.OPERACAO));
    expect(((await api('GET', '/planos', tokenOutro)).json() as Array<{ id: string }>).map((p) => p.id)).not.toContain(planoId);
  });

  it('código vencido (depois do check-out) é recusado', async () => {
    const conv = (await api('POST', '/convenios', base.adminToken, { nome: 'Palace Hotel' })).json() as { id: string };
    const c = await ctx.prisma.codigoConvenio.create({ data: { tenantId: base.tenant.id, convenioId: conv.id, codigo: 'ABCD2345', validoAte: new Date(Date.now() - 60_000) } });
    expect((await api('POST', '/me/convenios/codigo', base.clienteToken, { codigo: c.codigo })).json().error.code).toBe('CODIGO_VENCIDO');
  });
});

describe('reserva pelo app', () => {
  it('30 minutos para retirar, alerta no painel e a moto só pela cor', async () => {
    const lista = (await api('GET', '/me/motos-disponiveis', base.clienteToken)).json() as Array<Record<string, unknown>>;
    await criarMoto(ctx, base.tenant.id);
    const motos = (await api('GET', '/me/motos-disponiveis', base.clienteToken)).json() as Array<Record<string, unknown>>;
    expect(motos.length).toBe(lista.length + 1);
    for (const m of motos) {
      expect(m).not.toHaveProperty('chassi');
      expect(m).not.toHaveProperty('modelo');
      expect(String(m.nome)).toMatch(/^Veículo .*Mobloc$/);
    }

    const antes = Date.now();
    const { reserva } = await reservarPeloApp();
    expect(reserva.peloApp).toBe(true);
    const minutos = (reserva.expiraEm.getTime() - antes) / 60_000;
    expect(minutos).toBeGreaterThan(29);
    expect(minutos).toBeLessThanOrEqual(30.5);
    const alerta = await ctx.prisma.alerta.findFirstOrThrow({ where: { tenantId: base.tenant.id, tipo: 'LOCACAO_APP' } });
    expect(alerta.mensagem).toMatch(/Reserva pelo app/);
  });

  it('troca de moto antes de retirar mantém o prazo e libera a anterior', async () => {
    const { moto, reserva } = await reservarPeloApp();
    const nova = await criarMoto(ctx, base.tenant.id);
    const r = await api('POST', `/me/reservas/${reserva.id}/trocar-moto`, base.clienteToken, { motoId: nova.id });
    expect(r.statusCode, r.body).toBe(200);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('DISPONIVEL');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: nova.id } })).status).toBe('RESERVADA');
    const depois = await ctx.prisma.reserva.findUniqueOrThrow({ where: { id: reserva.id } });
    expect(depois.motoId).toBe(nova.id);
    expect(depois.expiraEm.getTime()).toBe(reserva.expiraEm.getTime());
  });

  it('arrependimento antes de retirar cancela, libera a moto e avisa a equipe', async () => {
    const { moto, reserva } = await reservarPeloApp();
    const r = await api('POST', `/me/reservas/${reserva.id}/cancelar`, base.clienteToken);
    expect(r.statusCode, r.body).toBe(200);
    expect((await ctx.prisma.reserva.findUniqueOrThrow({ where: { id: reserva.id } })).status).toBe('CANCELADA');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('DISPONIVEL');
    expect(await ctx.prisma.alerta.count({ where: { tenantId: base.tenant.id, tipo: 'LOCACAO_APP', mensagem: { contains: 'desist' } } })).toBeGreaterThan(0);
  });
});

describe('pagamento no app', () => {
  it('PIX copia e cola com o valor exato na chave da empresa; "Já paguei" avisa o financeiro', async () => {
    const { pagamento } = await reservarPeloApp();
    const formas = (await api('GET', '/me/pagamentos/formas', base.clienteToken)).json() as { pix: { ativo: boolean }; cartao: { ativo: boolean } };
    expect(formas).toMatchObject({ pix: { ativo: true }, cartao: { ativo: false } });

    const pix = await api('GET', `/me/pagamentos/${pagamento.id}/pix`, base.clienteToken);
    expect(pix.statusCode, pix.body).toBe(200);
    const { copiaECola } = pix.json() as { copiaECola: string };
    expect(copiaECola).toContain('br.gov.bcb.pix');
    expect(copiaECola).toContain('40131901000137');
    expect(copiaECola).toContain(`54${String((pagamento.valorCentavos / 100).toFixed(2).length).padStart(2, '0')}${(pagamento.valorCentavos / 100).toFixed(2)}`);

    // O comprovante sobe pelo mesmo caminho do app ("Anexar comprovante").
    const mp = multipart(PNG_BUF, 'image/png', 'comprovante.png');
    const up = await ctx.app.inject({ method: 'POST', url: '/api/v1/uploads?pasta=comprovantes', headers: { ...auth(base.clienteToken), ...mp.headers }, payload: mp.payload });
    expect(up.statusCode, up.body).toBe(201);
    const comp = (up.json() as { storageKey: string }).storageKey;
    expect(comp).toContain(`${base.tenant.id}/comprovantes/`);
    // Fora dessas pastas o cliente continua sem poder enviar.
    const mp2 = multipart(PNG_BUF);
    const proibido = await ctx.app.inject({ method: 'POST', url: '/api/v1/uploads?pasta=vistorias', headers: { ...auth(base.clienteToken), ...mp2.headers }, payload: mp2.payload });
    expect(proibido.statusCode).toBe(400);
    const inf = await api('POST', `/me/pagamentos/${pagamento.id}/informar-pago`, base.clienteToken, { comprovanteKey: comp });
    expect(inf.statusCode, inf.body).toBe(200);
    const p = await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pagamento.id } });
    expect(p.status).toBe('PENDENTE'); // só a equipe confirma o PIX
    expect(p.comprovanteKey).toBe(comp);
    expect(p.informadoPagoEm).not.toBeNull();
    expect(await ctx.prisma.alerta.count({ where: { tenantId: base.tenant.id, tipo: 'PAGAMENTO_INFORMADO' } })).toBe(1);
    // A equipe abre o comprovante no Financeiro.
    const ver = await api('GET', `/pagamentos/${pagamento.id}/comprovante`, base.adminToken);
    expect(ver.statusCode, ver.body).toBe(200);
    expect((ver.json() as { url: string }).url).toBeTruthy();

    const deOutro = await api('POST', `/me/pagamentos/${pagamento.id}/informar-pago`, base.clienteToken, { comprovanteKey: 'outro-tenant/comprovantes/x.png' });
    expect(deOutro.json().error.code).toBe('COMPROVANTE_INVALIDO');
  });

  it('cartão pela Cielo: link de crédito/débito, baixa automática quando aprovado', async () => {
    const cfg = await api('PUT', '/admin/integracoes/cielo_link', base.adminToken, { ativo: true, valores: { ...CRED, parcelasMax: '3', meios: 'credito_debito' } });
    expect(cfg.statusCode, cfg.body).toBe(200);
    const teste = await api('POST', '/admin/integracoes/cielo_link/testar', base.adminToken, { valores: CRED });
    expect((teste.json() as { ok: boolean }).ok).toBe(true);

    const { pagamento } = await reservarPeloApp();
    const link = await api('POST', `/me/pagamentos/${pagamento.id}/cartao`, base.clienteToken);
    expect(link.statusCode, link.body).toBe(200);
    const { url } = link.json() as { url: string };
    expect(url).toMatch(/^https:\/\/cielolink\.com\.br\//);
    const enviado = [...links.values()][0]!.body;
    expect(enviado).toMatchObject({ price: pagamento.valorCentavos, maxNumberOfInstallments: 3, shipping: { type: 'WithoutShipping' }, customLinkConfiguration: { paymentTypes: [{ type: 'CreditCard' }, { type: 'DebitCard' }] } });
    // Segundo pedido reaproveita o mesmo link (nunca dois links pagáveis).
    expect(((await api('POST', `/me/pagamentos/${pagamento.id}/cartao`, base.clienteToken)).json() as { url: string }).url).toBe(url);

    expect(((await api('GET', `/me/pagamentos/${pagamento.id}/cartao`, base.clienteToken)).json() as { situacao: string }).situacao).toBe('AGUARDANDO');
    [...links.values()][0]!.status = 'Paid';
    // A notificação da Cielo só dispara a consulta autenticada.
    const wh = await ctx.app.inject({ method: 'POST', url: `/api/v1/webhooks/cielo-link/${base.tenant.id}`, payload: { qualquer: 'coisa' } });
    expect(wh.statusCode).toBe(200);
    const pago = await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: pagamento.id } });
    expect(pago).toMatchObject({ status: 'PAGO', metodo: 'CARTAO', valorPagoCentavos: pagamento.valorCentavos });
    expect(((await api('GET', `/me/pagamentos/${pagamento.id}/cartao`, base.clienteToken)).json() as { situacao: string }).situacao).toBe('PAGO');
  });
});

describe('caução por plano', () => {
  it('define o valor e quais planos exigem; os demais ficam sem caução', async () => {
    const outro = await ctx.prisma.plano.create({ data: { tenantId: base.tenant.id, nome: 'Diário', tipo: 'DIARIO', duracaoDias: 1, valorCentavos: 5000, caucaoCentavos: 10000 } });
    const r = await api('PUT', '/planos/caucao', base.adminToken, { valorCentavos: 50000, planoIds: [base.plano.id] });
    expect(r.statusCode, r.body).toBe(200);
    expect((await ctx.prisma.plano.findUniqueOrThrow({ where: { id: base.plano.id } })).caucaoCentavos).toBe(50000);
    expect((await ctx.prisma.plano.findUniqueOrThrow({ where: { id: outro.id } })).caucaoCentavos).toBe(0);
    expect(await ctx.prisma.auditLog.count({ where: { tenantId: base.tenant.id, acao: 'CAUCAO_PLANOS_ATUALIZADA' } })).toBe(1);
  });
});
