import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { TraccarTrackerService } from '@/integrations/tracker';
import { auth, closeTestContext, createTestContext, imei, resetDb, seedBase, vin, type TestContext } from '../helpers/app';

/** Fetch falso: registra as chamadas e responde conforme a URL. */
const chamadas: Array<{ url: string; auth: string | null; body: string | null }> = [];
let respostaTraccar: { status: number; body: unknown } = { status: 200, body: [{ id: 777, uniqueId: 'x', name: 'x' }] };
const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  const headers = new Headers(init?.headers);
  chamadas.push({ url, auth: headers.get('authorization'), body: typeof init?.body === 'string' ? init.body : null });
  if (url.startsWith('https://rastreio.exemplo.com/')) {
    return new Response(JSON.stringify(respostaTraccar.body), { status: respostaTraccar.status, headers: { 'content-type': 'application/json' } });
  }
  if (url.startsWith('https://app.omie.com.br/')) {
    const ok = JSON.parse(String(init?.body)).app_secret === 'segredo-certo';
    return new Response(JSON.stringify(ok ? { empresas_cadastro: [{ razao_social: 'Mobloc Ltda' }] } : { faultstring: 'ERROR: Chave de acesso inválida' }), {
      status: ok ? 200 : 500,
      headers: { 'content-type': 'application/json' },
    });
  }
  return new Response('não esperado', { status: 599 });
};

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => {
  ctx = await createTestContext({ integracoesFetch: fakeFetch });
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
  chamadas.length = 0;
  respostaTraccar = { status: 200, body: [{ id: 777, uniqueId: 'x', name: 'x' }] };
});

const TOKEN = 'tok-traccar-super-secreto-1234';
const salvar = (provedor: string, payload: Record<string, unknown>, token = base.adminToken) =>
  ctx.app.inject({ method: 'PUT', url: `/api/v1/admin/integracoes/${provedor}`, headers: auth(token), payload });
const salvarTraccar = (ativo = true, valores: Record<string, string | null> = { baseUrl: 'https://rastreio.exemplo.com', token: TOKEN }) => salvar('traccar', { ativo, valores });

describe('integrações por empresa', () => {
  it('lista o catálogo e o estado de cada integração; só o ADMIN acessa', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/integracoes', headers: auth(base.adminToken) });
    expect(res.statusCode).toBe(200);
    const corpo = res.json();
    expect(corpo.catalogo.map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining(['traccar', 'pagarme', 'stone', 'banco', 'omie', 'genesis', 'clicksign', 'whatsapp', 'email']));
    expect(corpo.integracoes.find((i: { provedor: string }) => i.provedor === 'traccar').origem).toBe('nenhuma');

    await ctx.app.inject({ method: 'PUT', url: '/api/v1/admin/permissoes', headers: auth(base.adminToken), payload: { perfis: { OPERACAO: ['configuracoes.ver', 'configuracoes.editar'] } } });
    const op = await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/integracoes', headers: auth(base.tokenPara(Role.OPERACAO)) });
    expect(op.statusCode).toBe(403);
  });

  it('guarda o segredo cifrado e nunca o devolve', async () => {
    const res = await salvarTraccar();
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain(TOKEN);
    expect(res.json()).toMatchObject({ origem: 'painel', ativo: true, valores: { baseUrl: 'https://rastreio.exemplo.com' }, segredos: { token: { preenchido: true, final: '1234' } } });

    const row = await ctx.prisma.integracao.findFirstOrThrow({ where: { provedor: 'traccar' } });
    expect(JSON.stringify(row.config)).not.toContain(TOKEN);
    expect(Buffer.from(row.segredos!).toString('utf8')).not.toContain(TOKEN);

    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { acao: 'INTEGRACAO_SALVA' } });
    expect(JSON.stringify(log)).not.toContain(TOKEN);
  });

  it('segredo em branco mantém o salvo; null apaga', async () => {
    await salvarTraccar();
    await salvarTraccar(true, { baseUrl: 'https://rastreio.exemplo.com', token: '' });
    const i = await ctx.app.integracoes.service.ativa(base.tenant.id, 'traccar');
    expect(i?.valores.token).toBe(TOKEN);

    const apagar = await salvarTraccar(true, { baseUrl: 'https://rastreio.exemplo.com', token: null });
    expect(apagar.statusCode).toBe(400);
    expect(apagar.json().error.details).toHaveProperty('token');
  });

  it('valida os campos obrigatórios ao ativar', async () => {
    const res = await salvar('omie', { ativo: true, valores: { appKey: 'k' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toHaveProperty('appSecret');
    // Desativada pode ficar incompleta (rascunho).
    expect((await salvar('omie', { ativo: false, valores: { appKey: 'k' } })).statusCode).toBe(200);
  });

  it('o Traccar do painel passa a valer para a empresa na hora; desativado volta o padrão', async () => {
    await salvarTraccar();
    const t = await ctx.app.integracoes.tracker(base.tenant.id);
    expect(t).toBeInstanceOf(TraccarTrackerService);

    // Cadastro de moto resolve o device no Traccar da empresa (fetch falso devolve id 777).
    const moto = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/motos',
      headers: auth(base.adminToken),
      payload: { nome: 'Moto 1', imeiRastreador: imei(), cpfCnpjPagador: '52998224725', chassi: vin() },
    });
    expect(moto.statusCode).toBe(201);
    expect(moto.json().trackerDeviceId).toBe(777);
    expect(chamadas.some((c) => c.url.startsWith('https://rastreio.exemplo.com/api/devices?uniqueId=') && c.auth === `Bearer ${TOKEN}`)).toBe(true);

    await salvarTraccar(false);
    expect(await ctx.app.integracoes.tracker(base.tenant.id)).toBe(ctx.tracker);
  });

  it('outra empresa não usa a integração desta', async () => {
    await salvarTraccar();
    const outra = await ctx.prisma.tenant.create({ data: { nome: 'Outra', cnpj: '11222333000181', slug: 'outra' } });
    expect(await ctx.app.integracoes.tracker(outra.id)).toBe(ctx.tracker);
  });

  it('testa a conexão sem salvar e guarda o resultado quando já está salva', async () => {
    respostaTraccar = { status: 401, body: { message: 'unauthorized' } };
    const ruim = await ctx.app.inject({ method: 'POST', url: '/api/v1/admin/integracoes/traccar/testar', headers: auth(base.adminToken), payload: { valores: { baseUrl: 'https://rastreio.exemplo.com', token: 'errado' } } });
    expect(ruim.json()).toMatchObject({ ok: false });
    expect(ruim.json().mensagem).toContain('recusou');

    respostaTraccar = { status: 200, body: [] };
    await salvarTraccar();
    const bom = await ctx.app.inject({ method: 'POST', url: '/api/v1/admin/integracoes/traccar/testar', headers: auth(base.adminToken), payload: { valores: {} } });
    expect(bom.json()).toEqual({ ok: true, mensagem: 'Conectado ao Traccar.' });
    const lista = await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/integracoes', headers: auth(base.adminToken) });
    expect(lista.json().integracoes.find((i: { provedor: string }) => i.provedor === 'traccar').ultimoTeste).toMatchObject({ ok: true });
  });

  it('Omie: teste de conexão pelo ListarEmpresas', async () => {
    const ok = await ctx.app.inject({ method: 'POST', url: '/api/v1/admin/integracoes/omie/testar', headers: auth(base.adminToken), payload: { valores: { appKey: 'k', appSecret: 'segredo-certo' } } });
    expect(ok.json()).toEqual({ ok: true, mensagem: 'Conectado ao Omie (Mobloc Ltda).' });
    const call = JSON.parse(chamadas.find((c) => c.url.startsWith('https://app.omie.com.br/'))!.body!);
    expect(call).toMatchObject({ call: 'ListarEmpresas', app_key: 'k' });

    const ruim = await ctx.app.inject({ method: 'POST', url: '/api/v1/admin/integracoes/omie/testar', headers: auth(base.adminToken), payload: { valores: { appKey: 'k', appSecret: 'x' } } });
    expect(ruim.json()).toMatchObject({ ok: false, mensagem: 'O Omie respondeu: ERROR: Chave de acesso inválida' });
  });

  it('remove a integração e volta a valer o padrão', async () => {
    await salvarTraccar();
    const del = await ctx.app.inject({ method: 'DELETE', url: '/api/v1/admin/integracoes/traccar', headers: auth(base.adminToken) });
    expect(del.statusCode).toBe(204);
    expect(await ctx.app.integracoes.tracker(base.tenant.id)).toBe(ctx.tracker);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'INTEGRACAO_REMOVIDA' } })).toBe(1);
  });

  it('webhook da Pagar.me aceita o Basic Auth da empresa configurada no painel e recusa os demais', async () => {
    const r = await salvar('pagarme', { ativo: true, valores: { secretKey: 'sk_test_123456789', webhookUsuario: 'empresa', webhookSenha: 'senha-do-webhook' } });
    expect(r.statusCode).toBe(200);
    const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;
    const post = (authorization: string) =>
      ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/pagamentos', headers: { authorization }, payload: { id: 'hook_1', type: 'evento.desconhecido', data: {} } });
    expect((await post(basic('empresa', 'senha-do-webhook'))).statusCode).toBe(200);
    expect((await post(basic('empresa', 'errada'))).statusCode).toBe(401);
  });

  it('recusa provedor inexistente', async () => {
    expect((await salvar('inventado', { ativo: true, valores: {} })).statusCode).toBe(404);
  });
});
