import { createECDH, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import webpush from 'web-push';
import { chavesVapid, InscricaoPushExpirada, NotificationService, type NotificationTransports } from '@/integrations/notification';
import { auth, closeTestContext, createTestContext, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const api = (method: 'GET' | 'POST' | 'DELETE', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });
const b64url = (b: Buffer) => b.toString('base64url');

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
});

describe('chaves VAPID', () => {
  it('derivadas do segredo: fixas, no formato P-256 e aceitas pelo web-push', () => {
    const a = chavesVapid({ segredo: 'segredo-de-teste-com-32-caracteres!!', appUrl: 'https://painel.exemplo.com.br' });
    const b = chavesVapid({ segredo: 'segredo-de-teste-com-32-caracteres!!', appUrl: 'https://painel.exemplo.com.br' });
    expect(a).toEqual(b);
    expect(Buffer.from(a.publica, 'base64url')).toHaveLength(65);
    expect(a.assunto).toBe('https://painel.exemplo.com.br');
    expect(chavesVapid({ segredo: 'outro-segredo', appUrl: 'http://localhost:3000' }).publica).not.toBe(a.publica);

    // Cifra uma notificação de verdade (sem rede) para um aparelho com chaves válidas.
    const aparelho = createECDH('prime256v1');
    aparelho.generateKeys();
    const req = webpush.generateRequestDetails(
      { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: b64url(aparelho.getPublicKey()), auth: b64url(randomBytes(16)) } },
      JSON.stringify({ titulo: 'Oi', corpo: 'Teste' }),
      { vapidDetails: { subject: a.assunto, publicKey: a.publica, privateKey: a.privada } },
    );
    expect(req.headers.Authorization).toMatch(/^vapid t=.+, k=/);
  });

  it('usa as chaves do .env quando preenchidas', () => {
    const k = webpush.generateVAPIDKeys();
    expect(chavesVapid({ publica: k.publicKey, privada: k.privateKey, segredo: 'x', appUrl: 'http://localhost:3000' })).toMatchObject({ publica: k.publicKey, privada: k.privateKey, assunto: 'mailto:nao-responda@mobloc.local' });
  });
});

describe('inscrição do aparelho', () => {
  const inscricao = { endpoint: 'https://push.exemplo/aparelho-1', keys: { p256dh: 'BChave-p256dh-do-aparelho', auth: 'auth-do-aparelho' } };

  it('cliente pega a chave, inscreve, reinscreve sem duplicar e cancela', async () => {
    const cfg = await api('GET', '/me/push/config', base.clienteToken);
    expect(cfg.statusCode).toBe(200);
    expect(cfg.json().chavePublica).toMatch(/^[A-Za-z0-9_-]{80,}$/);

    expect((await api('POST', '/me/push/inscricoes', base.clienteToken, inscricao)).statusCode).toBe(201);
    expect((await api('POST', '/me/push/inscricoes', base.clienteToken, { ...inscricao, keys: { ...inscricao.keys, auth: 'auth-nova' } })).statusCode).toBe(201);
    const salvas = await ctx.prisma.inscricaoPush.findMany({ where: { endpoint: inscricao.endpoint } });
    expect(salvas).toHaveLength(1);
    expect(salvas[0]).toMatchObject({ userId: base.cliente.id, auth: 'auth-nova' });

    expect((await api('DELETE', '/me/push/inscricoes', base.clienteToken, { endpoint: inscricao.endpoint })).statusCode).toBe(200);
    expect(await ctx.prisma.inscricaoPush.count({ where: { endpoint: inscricao.endpoint } })).toBe(0);
  });

  it('a equipe não se inscreve (só o cliente recebe push)', async () => {
    expect((await api('POST', '/me/push/inscricoes', base.adminToken, inscricao)).statusCode).toBe(403);
    expect((await api('POST', '/me/push/inscricoes', base.clienteToken, { endpoint: 'nao-e-url', keys: inscricao.keys })).statusCode).toBe(400);
  });
});

describe('envio', () => {
  it('manda para todos os aparelhos e apaga o que o serviço de push diz não existir mais', async () => {
    await ctx.prisma.inscricaoPush.create({ data: { tenantId: base.tenant.id, userId: base.cliente.id, endpoint: 'https://push.exemplo/velho', p256dh: 'BVelho', auth: 'auth' } });
    const enviados: string[] = [];
    const transports: NotificationTransports = {
      push: async (i) => {
        if (i.endpoint.endsWith('/velho')) throw new InscricaoPushExpirada(i.endpoint);
        enviados.push(i.endpoint);
      },
      email: async () => undefined,
      whatsapp: async () => undefined,
    };
    const svc = new NotificationService(ctx.prisma, transports, ctx.events, ctx.app.log);
    const n = await svc.notificar({ tenantId: base.tenant.id, userId: base.cliente.id, tipo: 'TESTE', titulo: 'Oi', corpo: 'Teste', canais: ['PUSH'] });

    expect(enviados).toEqual([`https://push.teste/${base.cliente.id}`]);
    expect(await ctx.prisma.inscricaoPush.count({ where: { endpoint: 'https://push.exemplo/velho' } })).toBe(0);
    expect((await ctx.prisma.notificacao.findUnique({ where: { id: n!.id } }))?.erro).toBeNull();
  });

  it('cliente excluído (LGPD) perde as inscrições', async () => {
    const r = await api('DELETE', '/me', base.clienteToken, { confirmar: true });
    expect(r.statusCode).toBeLessThan(300);
    expect(await ctx.prisma.inscricaoPush.count({ where: { userId: base.cliente.id } })).toBe(0);
  });
});
