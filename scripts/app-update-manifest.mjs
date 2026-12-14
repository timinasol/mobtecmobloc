#!/usr/bin/env node
// Monta a pasta de uma release de atualização do app a partir do `expo export`.
// Uso: node scripts/app-update-manifest.mjs <dist> <expo-config.json> <plataforma> <saida>
// Gera em <saida>: os arquivos com nomes planos (bundle-<md5>.hbc, <md5>.<ext>) e update.json,
// lido pela API em /api/v1/app-updates (protocolo Expo Updates v1).
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const [dist, configPath, plataforma, saida] = process.argv.slice(2);
if (!dist || !configPath || !plataforma || !saida) {
  console.error('uso: app-update-manifest.mjs <dist> <expo-config.json> <plataforma> <saida>');
  process.exit(1);
}

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json',
  mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4',
};

const expoConfig = JSON.parse(readFileSync(configPath, 'utf8'));
const runtime = typeof expoConfig.runtimeVersion === 'string' ? expoConfig.runtimeVersion : expoConfig.version;
if (expoConfig.runtimeVersion && typeof expoConfig.runtimeVersion !== 'string' && expoConfig.runtimeVersion.policy !== 'appVersion') {
  console.error('runtimeVersion precisa ser string ou { policy: "appVersion" }');
  process.exit(1);
}
const meta = JSON.parse(readFileSync(join(dist, 'metadata.json'), 'utf8')).fileMetadata[plataforma];
if (!meta) {
  console.error(`metadata.json sem a plataforma ${plataforma}`);
  process.exit(1);
}

mkdirSync(saida, { recursive: true });
function arquivo(caminho, ext, prefixo = '', contentType, fileExtension) {
  const dados = readFileSync(join(dist, caminho));
  const key = createHash('md5').update(dados).digest('hex');
  const hash = createHash('sha256').update(dados).digest('base64url');
  const name = `${prefixo}${key}.${ext}`;
  copyFileSync(join(dist, caminho), join(saida, name));
  return { name, hash, key, contentType: contentType ?? MIME[ext] ?? 'application/octet-stream', fileExtension: fileExtension ?? `.${ext}` };
}

const extBundle = extname(meta.bundle).slice(1) || 'bundle';
const launchAsset = arquivo(meta.bundle, extBundle, 'bundle-', 'application/javascript', '.bundle');

const vistos = new Set();
const assets = [];
for (const a of meta.assets) {
  const item = arquivo(a.path, a.ext);
  if (vistos.has(item.name)) continue;
  vistos.add(item.name);
  assets.push(item);
}

const update = {
  id: randomUUID(),
  createdAt: new Date().toISOString(),
  runtimeVersion: runtime,
  platform: plataforma,
  launchAsset,
  assets,
  extra: { expoClient: { ...expoConfig, runtimeVersion: runtime } },
};
writeFileSync(join(saida, 'update.json'), JSON.stringify(update));
writeFileSync(join(saida, 'RUNTIME'), runtime);
console.log(`atualização ${update.id}: runtime ${runtime}, ${assets.length} arquivos`);
