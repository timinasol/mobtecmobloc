import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auth, closeTestContext, createTestContext, resetDb, seedBase, type TestContext } from '../helpers/app';

/** Evolution API falsa: guarda o estado da instância e as mensagens enviadas. */
const CHAVE = 'chave-evolution-de-teste';
/** `estado` = conexão viva (connectionState); `salvo` = o que a Evolution gravou no banco (fetchInstances). */
let instancia: { nome: string; estado: 'open' | 'connecting' | 'close'; salvo?: 'open' | 'connecting' | 'close'; ownerJid?: string; profileName?: string } | null = null;
let webhook: { url: string; headers: Record<string, string>; events: string[] } | null = null;
const enviadas: Array<{ instancia: string; number: string; text: string }> = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.host !== 'whatsapp:8080') return json(599, {});
  if (new Headers(init?.headers).get('apikey') !== CHAVE) return json(401, { status: 401, error: 'Unauthorized' });
  const [, grupo, acao, nome] = url.pathname.split('/');
  if (grupo === 'instance' && acao === 'fetchInstances') {
    const filtro = url.searchParams.get('instanceName');
    if (!instancia || instancia.nome !== filtro) return json(404, { status: 404, error: 'Not Found', response: { message: [`Instance "${filtro}" not found`] } });
    return json(200, [{ name: instancia.nome, connectionStatus: instancia.salvo ?? instancia.estado, ownerJid: instancia.ownerJid ?? null, profileName: instancia.profileName ?? null }]);
  }
  const naoExiste = () => json(404, { status: 404, error: 'Not Found', response: { message: [`The "${nome}" instance does not exist`] } });
  if (grupo === 'instance' && acao === 'create') {
    instancia = { nome: JSON.parse(String(init?.body)).instanceName, estado: 'close' };
    return json(201, { instance: { instanceName: instancia.nome } });
  }
  if (!instancia || instancia.nome !== decodeURIComponent(nome ?? '')) return naoExiste();
  if (grupo === 'instance' && acao === 'connectionState') return json(200, { instance: { instanceName: instancia.nome, state: instancia.estado } });
  if (grupo === 'webhook' && acao === 'set') {
    webhook = (JSON.parse(String(init?.body)) as { webhook: { url: string; headers: Record<string, string>; events: string[] } }).webhook;
    return json(201, { webhook });
  }
  if (acao === 'connect') {
    instancia.estado = 'connecting';
    return json(200, { pairingCode: null, code: '2@qr-de-teste', base64: 'data:image/png;base64,AAAA', count: 1 });
  }
  if (acao === 'logout') {
    if (instancia.estado === 'close') return json(400, { status: 400, error: 'Bad Request', response: { message: ['The "mobloc" instance is not connected'] } });
    instancia.estado = 'close';
    return json(200, { status: 'SUCCESS', error: false, response: { message: 'Instance logged out' } });
  }
  if (grupo === 'message' && acao === 'sendText') {
    if (instancia.estado !== 'open') return json(400, { status: 400, error: 'Bad Request' });
    const b = JSON.parse(String(init?.body)) as { number: string; text: string };
    enviadas.push({ instancia: instancia.nome, ...b });
    return json(201, { key: { id: `ENVIO-${enviadas.length}`, remoteJid: `${b.number}@s.whatsapp.net`, fromMe: true }, status: 'PENDING' });
  }
  return json(599, {});
};

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const api = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, token = base.adminToken) =>
  ctx.app.inject({ method, url: `/api/v1/admin/integracoes${url}`, headers: auth(token), ...(payload ? { payload } : {}) });
const salvarEvolution = (valores: Record<string, string> = { token: CHAVE }) =>
  api('PUT', '/whatsapp', { ativo: true, valores: { provedor: 'evolution', apiUrl: 'http://whatsapp:8080', instancia: 'mobloc', ...valores } });

beforeAll(async () => {
  ctx = await createTestContext({ integracoesFetch: fakeFetch });
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
  instancia = null;
  webhook = null;
  enviadas.length = 0;
});

describe('WhatsApp pela Evolution API', () => {
  it('conecta o número por QR Code, envia teste e notificações; desconecta', async () => {
    expect((await api('POST', '/whatsapp/conectar')).json().error.code).toBe('WHATSAPP_NAO_CONFIGURADO');
    expect((await salvarEvolution()).statusCode).toBe(200);

    const teste = await api('POST', '/whatsapp/testar', { valores: {} });
    expect(teste.json()).toMatchObject({ ok: true, mensagem: expect.stringContaining('conecte o número') });

    const qr = await api('POST', '/whatsapp/conectar');
    expect(qr.statusCode).toBe(200);
    expect(qr.json()).toEqual({ estado: 'conectando', qrCodigo: '2@qr-de-teste', qrImagem: 'data:image/png;base64,AAAA', codigoPareamento: null });
    expect(instancia).toMatchObject({ nome: 'mobloc' });
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'WHATSAPP_CONEXAO_INICIADA' } })).toBe(1);

    // Antes de ler o QR, a mensagem de teste explica o que falta.
    expect((await api('POST', '/whatsapp/mensagem-teste', { telefone: '(34) 98888-7777' })).json().error.code).toBe('WHATSAPP_DESCONECTADO');
    Object.assign(instancia!, { estado: 'open', ownerJid: '5534977776666@s.whatsapp.net', profileName: 'Mobloc Locações' }); // o celular leu o QR
    expect((await api('GET', '/whatsapp/conexao')).json()).toEqual({ estado: 'conectado', numero: '5534977776666', nome: 'Mobloc Locações', tempoReal: false });

    expect((await api('POST', '/whatsapp/mensagem-teste', { telefone: '(34) 98888-7777' })).statusCode).toBe(200);
    expect(enviadas[0]).toMatchObject({ instancia: 'mobloc', number: '5534988887777', text: expect.stringContaining('mensagem de teste') });

    // Notificação real ao cliente sai pelo WhatsApp da empresa.
    await ctx.app.notifier.notificar({ tenantId: base.tenant.id, userId: base.cliente.id, tipo: 'TESTE', titulo: 'Olá', corpo: 'Sua fatura vence amanhã', canais: ['WHATSAPP'] });
    expect(enviadas[1]).toMatchObject({ number: '5534999998888', text: 'Olá\nSua fatura vence amanhã' });

    expect((await api('POST', '/whatsapp/desconectar')).json()).toEqual({ estado: 'desconectado' });
    expect((await api('POST', '/whatsapp/desconectar')).statusCode).toBe(200); // já desconectado: sem erro
  });

  it('chave errada vira mensagem clara no QR Code e no teste de conexão', async () => {
    await salvarEvolution({ token: 'chave-errada' });
    const r = await api('POST', '/whatsapp/conectar');
    expect(r.statusCode).toBe(502);
    expect(r.json().error.code).toBe('WHATSAPP_CHAVE_INVALIDA');
    expect((await api('POST', '/whatsapp/testar', { valores: {} })).json()).toMatchObject({ ok: false, mensagem: expect.stringContaining('EVOLUTION_API_KEY') });
  });

  it('valida o telefone do teste e exige a integração ativa; só ADMIN', async () => {
    expect((await api('POST', '/whatsapp/mensagem-teste', { telefone: '(34) 98888-7777' })).json().error.code).toBe('WHATSAPP_NAO_CONFIGURADO');
    await salvarEvolution();
    expect((await api('POST', '/whatsapp/mensagem-teste', { telefone: 'abc' })).statusCode).toBe(400);
    expect((await api('GET', '/whatsapp/conexao', undefined, base.clienteToken)).statusCode).toBe(403);
  });

  it('estado vem da conexão viva: banco da Evolution dizendo "open" com o celular desconectado não engana', async () => {
    await salvarEvolution();
    // Instância criada antes, sessão caiu (ex.: aparelho removido / Evolution reiniciou) mas o banco ficou "open".
    instancia = { nome: 'mobloc', estado: 'connecting', salvo: 'open', ownerJid: '5534977776666@s.whatsapp.net' };
    expect((await api('GET', '/whatsapp/conexao')).json()).toEqual({ estado: 'conectando', numero: null, nome: null, tempoReal: false });
    instancia.estado = 'close';
    expect((await api('GET', '/whatsapp/conexao')).json()).toMatchObject({ estado: 'desconectado' });
    expect((await api('POST', '/whatsapp/mensagem-teste', { telefone: '(34) 98888-7777' })).json().error.code).toBe('WHATSAPP_DESCONECTADO');
    expect(enviadas).toHaveLength(0);
  });
});
