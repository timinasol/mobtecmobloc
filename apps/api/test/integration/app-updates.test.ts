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
const DL = 'https://github.com/timinasol/mobtecmobloc/releases/download';
const release = (id: number, tag: string, criada: string) => ({
  id, tag_name: tag, draft: false, created_at: criada,
  assets: ['update.json', `bundle-${md5(bundle)}.hbc`, `${md5(icone)}.png`].map((n) => ({ name: n, browser_download_url: `${DL}/${tag}/${n}`, size: 1 })),
});
const releases = [
  release(11, 'app-update-android-1.0.0-aaaaaaa', '2026-12-13T10:00:00Z'),
  release(12, 'app-update-android-1.0.0-bbbbbbb', '2026-12-14T10:00:00Z'),
  release(13, 'app-update-android-2.0.0-ccccccc', '2026-12-14T11:00:00Z'),
  { id: 14, tag_name: 'v1.0.0', draft: false, created_at: '2026-12-14T12:00:00Z', assets: [] },
];
const ids: Record<string, string> = { aaaaaaa: '11111111-1111-4111-8111-111111111111', bbbbbbb: '22222222-2222-4222-8222-222222222222', ccccccc: '33333333-3333-4333-8333-333333333333' };
let chamadasLista = 0;
let githubFora = false;
const fakeFetch: typeof fetch = async (input) => {
  const url = String(input);
  if (githubFora) return new Response('erro', { status: 503 });
  if (url.startsWith('https://api.github.com/repos/timinasol/mobtecmobloc/releases')) {
    chamadasLista++;
    return Response.json(releases);
  }
  const m = url.match(/releases\/download\/app-update-android-([\d.]+)-(\w+)\/(.+)$/);
  if (m) {
    const [, runtime, commit, nome] = m;
    if (nome === 'update.json') return Response.json(update(ids[commit!]!, runtime!));
    if (nome!.startsWith('bundle-')) return new Response(bundle);
    return new Response(icone);
  }
  return new Response('não encontrado', { status: 404 });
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
    expect(m.launchAsset.url).toBe(`http://localhost:3333/api/v1/app-updates/assets/12/bundle-${md5(bundle)}.hbc`);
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

  it('não entrega arquivo fora da atualização e cacheia a lista do GitHub', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/app-updates/assets/12/outro.png' })).statusCode).toBe(404);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/app-updates/assets/12/..%2Fsegredo' })).statusCode).toBe(400);
    const antes = chamadasLista;
    await manifesto({ 'expo-platform': 'android', 'expo-runtime-version': '2.0.0' });
    expect(chamadasLista).toBe(antes);
  });

  it('GitHub fora do ar: continua com a última lista conhecida', async () => {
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
