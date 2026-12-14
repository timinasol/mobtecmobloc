import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestContext, createTestContext, type TestContext } from '../helpers/app';

/** GitHub falso: releases `app-update-*` com update.json e arquivos, como o workflow publica. */
const bundle = Buffer.from('console.log("app v2")');
const icone = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const sha = (b: Buffer) => createHash('sha256').update(b).digest('base64url');
const md5 = (b: Buffer) => createHash('md5').update(b).digest('hex');
const arq = (b: Buffer, name: string, contentType: string, fileExtension: string) => ({ name, hash: sha(b), key: md5(b), contentType, fileExtension });
const update = (id: string, runtimeVersion: string) => ({
  id,
  createdAt: '2026-12-14T12:00:00.000Z',
  runtimeVersion,
  platform: 'android',
  launchAsset: arq(bundle, `bundle-${md5(bundle)}.hbc`, 'application/javascript', '.bundle'),
  assets: [arq(icone, `${md5(icone)}.png`, 'image/png', '.png')],
  extra: { expoClient: { name: 'Mobloc', version: runtimeVersion } },
});
const indice: Record<string, { tag: string; commit: string }> = {
  'android-1.0.0': { tag: 'app-update-android-1.0.0-bbbbbbb', commit: 'bbbbbbb' },
  'android-2.0.0': { tag: 'app-update-android-2.0.0-ccccccc', commit: 'ccccccc' },
};
const ids: Record<string, string> = { aaaaaaa: '11111111-1111-4111-8111-111111111111', bbbbbbb: '22222222-2222-4222-8222-222222222222', ccccccc: '33333333-3333-4333-8333-333333333333' };
let chamadasIndice = 0;
let githubFora = false;
const fakeFetch: typeof fetch = async (input) => {
  const url = String(input);
  if (githubFora) return new Response('erro', { status: 503 });
  if (url.startsWith('https://api.github.com')) throw new Error('não deve usar a API do GitHub');
  const idx = url.match(/^https:\/\/github\.com\/timinasol\/mobtecmobloc\/releases\/download\/app-updates-index\/([\w.-]+)\.json$/);
  if (idx) {
    chamadasIndice++;
    const i = indice[idx[1]!];
    if (!i) return new Response('Not Found', { status: 404 });
    const [plat, runtime] = idx[1]!.split('-');
    return Response.json({ ...update(ids[i.commit]!, runtime!), platform: plat, tag: i.tag });
  }
  const m = url.match(/releases\/download\/app-update-android-([\d.]+)-(\w+)\/(.+)$/);
  if (m) {
    const [, runtime, commit, nome] = m;
    if (nome === 'update.json') return Response.json(update(ids[commit!]!, runtime!));
    if (nome === `bundle-${md5(bundle)}.hbc`) return new Response(bundle);
    if (nome === `${md5(icone)}.png`) return new Response(icone);
  }
  return new Response('Not Found', { status: 404 });
};

let ctx: TestContext;
beforeAll(async () => { ctx = await createTestContext({ appUpdatesFetch: fakeFetch }); });
afterAll(async () => { await closeTestContext(ctx); });

const manifesto = (headers: Record<string, string>) => ctx.app.inject({ method: 'GET', url: '/api/v1/app-updates/manifest', headers });

describe('atualização automática do app (Expo Updates)', () => {
  it('entrega a atualização mais nova do mesmo runtime em multipart, com os arquivos pela API', async () => {
    const r = await manifesto({ 'expo-platform': 'android', 'expo-runtime-version': '1.0.0', 'expo-protocol-version': '1' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['expo-protocol-version']).toBe('1');
    expect(r.headers['content-type']).toMatch(/^multipart\/mixed; boundary=/);
    const boundary = String(r.headers['content-type']).split('boundary=')[1]!;
    const parte = r.body.split(`--${boundary}`)[1]!;
    expect(parte).toContain('name="manifest"');
    const m = JSON.parse(parte.split('\r\n\r\n')[1]!.trim());
    expect(m).toMatchObject({ id: ids.bbbbbbb, runtimeVersion: '1.0.0', metadata: {}, extra: { expoClient: { name: 'Mobloc' } } });
    expect(m.launchAsset.url).toBe(`http://localhost:3333/api/v1/app-updates/assets/app-update-android-1.0.0-bbbbbbb/bundle-${md5(bundle)}.hbc`);
    expect(m.launchAsset).toMatchObject({ hash: sha(bundle), contentType: 'application/javascript', fileExtension: '.bundle' });

    const caminho = new URL(m.assets[0].url).pathname;
    const a = await ctx.app.inject({ method: 'GET', url: caminho });
    expect(a.statusCode).toBe(200);
    expect(a.headers['content-type']).toBe('image/png');
    expect(sha(a.rawPayload)).toBe(m.assets[0].hash);
    const b = await ctx.app.inject({ method: 'GET', url: new URL(m.launchAsset.url).pathname });
    expect(sha(b.rawPayload)).toBe(m.launchAsset.hash);
  });

  it('runtime sem atualização publicada responde 204 (o app segue com o que tem)', async () => {
    const r = await manifesto({ 'expo-platform': 'android', 'expo-runtime-version': '0.9.0' });
    expect(r.statusCode).toBe(204);
    expect((await manifesto({ 'expo-platform': 'ios', 'expo-runtime-version': '1.0.0' })).statusCode).toBe(204);
  });

  it('não entrega arquivo fora da atualização e cacheia o índice', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/app-updates/assets/app-update-android-1.0.0-bbbbbbb/outro.png' })).statusCode).toBe(404);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/app-updates/assets/app-update-android-1.0.0-bbbbbbb/..%2Fsegredo' })).statusCode).toBe(400);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/app-updates/assets/outra-tag/x.png' })).statusCode).toBe(400);
    // release antiga (fora do índice) continua servindo seus arquivos a quem já tem o manifesto
    expect((await ctx.app.inject({ method: 'GET', url: `/api/v1/app-updates/assets/app-update-android-1.0.0-aaaaaaa/${md5(icone)}.png` })).statusCode).toBe(200);
    await manifesto({ 'expo-platform': 'android', 'expo-runtime-version': '2.0.0' });
    const antes = chamadasIndice;
    await manifesto({ 'expo-platform': 'android', 'expo-runtime-version': '2.0.0' });
    expect(chamadasIndice).toBe(antes);
  });

  it('GitHub fora do ar: continua com o último índice conhecido', async () => {
    githubFora = true;
    try {
      const r = await manifesto({ 'expo-platform': 'android', 'expo-runtime-version': '1.0.0' });
      expect(r.statusCode).toBe(200);
    } finally {
      githubFora = false;
    }
  });

  it('sem plataforma/versão responde 400', async () => {
    expect((await manifesto({})).statusCode).toBe(400);
  });
});
