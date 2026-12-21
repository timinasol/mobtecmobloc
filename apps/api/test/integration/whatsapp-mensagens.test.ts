import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, resetDb, seedBase, type TestContext } from '../helpers/app';

/** Evolution falsa já conectada: guarda o webhook configurado e as mensagens enviadas. */
const CHAVE = 'chave-evolution-de-teste';
let webhook: { url: string; headers: Record<string, string>; events: string[] } | null = null;
let estado: 'open' | 'close' = 'open';
const enviadas: Array<{ number: string; text: string }> = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.host !== 'whatsapp:8080' || new Headers(init?.headers).get('apikey') !== CHAVE) return json(401, {});
  const [, grupo, acao] = url.pathname.split('/');
  if (acao === 'fetchInstances') return json(200, [{ name: 'mobloc', connectionStatus: 'open', ownerJid: '5534977776666@s.whatsapp.net', profileName: 'Mobloc' }]);
  if (acao === 'connectionState') return json(200, { instance: { instanceName: 'mobloc', state: estado } });
  if (grupo === 'webhook' && acao === 'set') {
    webhook = (JSON.parse(String(init?.body)) as { webhook: typeof webhook }).webhook;
    return json(201, {});
  }
  if (grupo === 'message' && acao === 'sendText') {
    const b = JSON.parse(String(init?.body)) as { number: string; text: string };
    enviadas.push(b);
    return json(201, { key: { id: `ENVIO-${enviadas.length}`, remoteJid: `${b.number}@s.whatsapp.net`, fromMe: true } });
  }
  return json(599, {});
};

const msg = (over: { id: string; jid?: string; fromMe?: boolean; texto?: string; message?: object; tipo?: string; nome?: string; evento?: string }) => ({
  event: over.evento ?? 'messages.upsert',
  instance: 'mobloc',
  data: {
    key: { id: over.id, remoteJid: over.jid ?? '553499998888@s.whatsapp.net', fromMe: over.fromMe ?? false },
    pushName: over.nome ?? 'João',
    message: over.message ?? { conversation: over.texto ?? 'Oi, minha moto parou' },
    messageType: over.tipo ?? 'conversation',
    messageTimestamp: Math.floor(Date.now() / 1000),
  },
});

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const api = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, token = base.adminToken) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });
const evolutionManda = (corpo: object, assinatura = webhook?.headers['x-mobloc-whatsapp'] ?? '') =>
  ctx.app.inject({ method: 'POST', url: `/api/v1/webhooks/whatsapp/${base.tenant.id}`, headers: { 'x-mobloc-whatsapp': assinatura }, payload: corpo });

beforeAll(async () => {
  ctx = await createTestContext({ integracoesFetch: fakeFetch, env: { WHATSAPP_WEBHOOK_BASE_URL: 'http://api:3333' } });
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
  webhook = null;
  estado = 'open';
  enviadas.length = 0;
  const r = await api('PUT', '/admin/integracoes/whatsapp', { ativo: true, valores: { provedor: 'evolution', apiUrl: 'http://whatsapp:8080', instancia: 'mobloc', token: CHAVE } });
  expect(r.statusCode, r.body).toBe(200);
});

describe('mensagens do WhatsApp em tempo real', () => {
  it('conferir a conexão liga o webhook; mensagens recebidas e enviadas aparecem na conversa e no tempo real', async () => {
    const conexao = (await api('GET', '/admin/integracoes/whatsapp/conexao')).json();
    expect(conexao).toEqual({ estado: 'conectado', numero: '5534977776666', nome: 'Mobloc', tempoReal: true });
    expect(webhook).toMatchObject({ url: `http://api:3333/api/v1/webhooks/whatsapp/${base.tenant.id}`, events: ['MESSAGES_UPSERT', 'SEND_MESSAGE', 'CONNECTION_UPDATE'] });

    const aoVivo: unknown[] = [];
    const off = ctx.events.on('whatsapp.mensagem', (e) => aoVivo.push(e));

    // Sem a assinatura certa, nada entra.
    expect((await evolutionManda(msg({ id: 'A1' }), 'errada')).statusCode).toBe(401);

    expect((await evolutionManda(msg({ id: 'A1' }))).json()).toEqual({ status: 'MENSAGEM' });
    expect((await evolutionManda(msg({ id: 'A1' }))).json()).toEqual({ status: 'MENSAGEM' }); // repetido: não duplica
    expect((await evolutionManda(msg({ id: 'A2', tipo: 'imageMessage', message: { imageMessage: { caption: 'arranhão' } } }))).statusCode).toBe(200);
    // Grupo, status e reação são ignorados.
    expect((await evolutionManda(msg({ id: 'G1', jid: '12036302@g.us' }))).json()).toEqual({ status: 'IGNORADO' });
    expect((await evolutionManda(msg({ id: 'S1', jid: 'status@broadcast' }))).json()).toEqual({ status: 'IGNORADO' });
    expect((await evolutionManda(msg({ id: 'R1', tipo: 'reactionMessage', message: { reactionMessage: { text: '👍' } } }))).json()).toEqual({ status: 'IGNORADO' });
    expect(aoVivo).toHaveLength(2);
    expect(aoVivo[0]).toMatchObject({ tenantId: base.tenant.id, telefone: '553499998888', mensagem: { texto: 'Oi, minha moto parou', deMim: false, nome: 'João', clienteId: base.cliente.id } });

    const atend = base.tokenPara(Role.ATENDIMENTO);
    expect((await api('GET', '/whatsapp/situacao', undefined, atend)).json()).toEqual({ estado: 'conectado', tempoReal: true });
    const conversas = (await api('GET', '/whatsapp/conversas', undefined, atend)).json();
    // Celular antigo sem o 9 casa com o cliente cadastrado (34) 99999-8888.
    expect(conversas).toEqual([expect.objectContaining({ telefone: '553499998888', nome: 'Cliente', cliente: { id: base.cliente.id, nome: 'Cliente' }, naoLidas: 2, ultimaMensagem: expect.objectContaining({ texto: '📷 Foto: arranhão' }) })]);

    // Abrir a conversa marca como lidas.
    const lista = (await api('GET', '/whatsapp/conversas/553499998888/mensagens', undefined, atend)).json() as Array<{ texto: string }>;
    expect(lista.map((m) => m.texto)).toEqual(['Oi, minha moto parou', '📷 Foto: arranhão']);
    expect((await api('GET', '/whatsapp/conversas', undefined, atend)).json()[0].naoLidas).toBe(0);

    // Resposta pelo painel sai pelo número da empresa; o aviso de envio da Evolution não duplica.
    const resp = await api('POST', '/whatsapp/conversas/553499998888/mensagens', { texto: 'Já vamos ver!' }, atend);
    expect(resp.statusCode, resp.body).toBe(201);
    expect(enviadas).toEqual([{ number: '553499998888', text: 'Já vamos ver!' }]);
    await evolutionManda(msg({ id: 'ENVIO-1', fromMe: true, evento: 'send.message', texto: 'Já vamos ver!' }));
    // Mensagem mandada direto do celular da empresa também aparece.
    await evolutionManda(msg({ id: 'CEL-1', fromMe: true, texto: 'Mandei do celular' }));
    const depois = (await api('GET', '/whatsapp/conversas/553499998888/mensagens', undefined, atend)).json() as Array<{ texto: string; deMim: boolean; autor: { nome: string } | null }>;
    expect(depois.map((m) => [m.texto, m.deMim])).toEqual([['Oi, minha moto parou', false], ['📷 Foto: arranhão', false], ['Já vamos ver!', true], ['Mandei do celular', true]]);
    expect(depois[2]!.autor).not.toBeNull();
    off();
  });

  it('mudança de conexão chega ao painel; resposta com o número desconectado é recusada', async () => {
    await api('GET', '/admin/integracoes/whatsapp/conexao');
    const conexoes: unknown[] = [];
    const off = ctx.events.on('whatsapp.conexao', (e) => conexoes.push(e));
    expect((await evolutionManda({ event: 'connection.update', instance: 'mobloc', data: { instance: 'mobloc', state: 'close', statusReason: 401 } })).json()).toEqual({ status: 'CONEXAO' });
    expect(conexoes).toEqual([{ tenantId: base.tenant.id, estado: 'desconectado' }]);
    off();
    estado = 'close';
    const r = await api('POST', '/whatsapp/conversas/553499998888/mensagens', { texto: 'oi' }, base.tokenPara(Role.ATENDIMENTO));
    expect(r.json().error.code).toBe('WHATSAPP_DESCONECTADO');
    expect(enviadas).toHaveLength(0);
    expect((await api('GET', '/whatsapp/situacao', undefined, base.tokenPara(Role.ATENDIMENTO))).json()).toEqual({ estado: 'desconectado', tempoReal: false });
  });

  it('só quem atende vê as conversas', async () => {
    expect((await api('GET', '/whatsapp/conversas', undefined, base.clienteToken)).statusCode).toBe(403);
    expect((await api('GET', '/whatsapp/conversas', undefined, base.tokenPara(Role.VISTORIADOR))).statusCode).toBe(403);
  });
});
