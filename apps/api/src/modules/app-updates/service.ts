import { z } from 'zod';
import { DomainError } from '@/lib/errors';

/**
 * Servidor próprio de atualizações do app (protocolo Expo Updates v1), sem conta no Expo.
 *
 * O workflow `app-update.yml` exporta o bundle do app a cada mudança na main e publica:
 *  - uma release `app-update-<plataforma>-<runtime>-<commit>` com os arquivos e o `update.json`;
 *  - na release fixa `app-updates-index`, o arquivo `<plataforma>-<runtime>.json` (cópia do
 *    `update.json` + `tag`) apontando para a mais nova.
 * Tudo é lido pelos links de download das releases (sem a API do GitHub e seu limite de consultas).
 * O app só conversa com a nossa API, que monta o manifesto e repassa os arquivos.
 */

const arquivoSchema = z.object({
  name: z.string().regex(/^[\w.-]+$/),
  hash: z.string(),
  key: z.string(),
  contentType: z.string(),
  fileExtension: z.string(),
});
export const updateJsonSchema = z.object({
  id: z.string().uuid(),
  createdAt: z.string(),
  runtimeVersion: z.string(),
  platform: z.enum(['android', 'ios']),
  launchAsset: arquivoSchema,
  assets: z.array(arquivoSchema),
  extra: z.record(z.unknown()).default({}),
});
export type UpdateJson = z.infer<typeof updateJsonSchema>;
const indiceSchema = updateJsonSchema.extend({ tag: z.string() });

export const TAG_INDICE = 'app-updates-index';
export const TAG_VALIDA = /^app-update-[\w.-]+$/;
const INDICE_TTL_MS = 2 * 60 * 1000;
const CACHE_ARQUIVOS_MAX = 64 * 1024 * 1024;

export class AtualizacoesAppService {
  private readonly indices = new Map<string, { em: number; valor: (UpdateJson & { tag: string }) | null }>();
  private readonly porTag = new Map<string, UpdateJson>();
  private readonly arquivos = new Map<string, Buffer>();
  private bytesCache = 0;

  constructor(
    private readonly repo: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private download(tag: string, nome: string, timeoutMs = 15_000) {
    return this.fetchFn(`https://github.com/${this.repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(nome)}`, {
      headers: { 'user-agent': 'mobloc-api' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  /** Atualização mais nova para a plataforma e runtime do aparelho (ou null). */
  async maisRecente(platform: string, runtimeVersion: string): Promise<{ tag: string; update: UpdateJson } | null> {
    const chave = `${platform}-${runtimeVersion}`;
    const cache = this.indices.get(chave);
    if (cache && Date.now() - cache.em < INDICE_TTL_MS) return cache.valor && { tag: cache.valor.tag, update: cache.valor };
    let valor: (UpdateJson & { tag: string }) | null;
    try {
      const r = await this.download(TAG_INDICE, `${chave}.json`);
      if (r.status === 404) valor = null;
      else if (!r.ok) throw new Error(`GitHub ${r.status}`);
      else valor = indiceSchema.parse(await r.json());
    } catch (e) {
      // GitHub fora do ar: segue com o último índice conhecido.
      if (cache) return cache.valor && { tag: cache.valor.tag, update: cache.valor };
      throw new DomainError('Não foi possível consultar as atualizações do app.', 'ATUALIZACOES_INDISPONIVEIS', 502, { causa: e instanceof Error ? e.message : String(e) });
    }
    if (valor && (valor.platform !== platform || valor.runtimeVersion !== runtimeVersion || !TAG_VALIDA.test(valor.tag))) valor = null;
    this.indices.set(chave, { em: Date.now(), valor });
    if (valor) this.porTag.set(valor.tag, valor);
    return valor && { tag: valor.tag, update: valor };
  }

  /** Manifesto no formato do protocolo Expo Updates. */
  manifesto(tag: string, update: UpdateJson, baseUrl: string) {
    const asset = ({ name, ...a }: UpdateJson['launchAsset']) => ({ ...a, url: `${baseUrl}/${tag}/${name}` });
    return {
      id: update.id,
      createdAt: update.createdAt,
      runtimeVersion: update.runtimeVersion,
      launchAsset: asset(update.launchAsset),
      assets: update.assets.map(asset),
      metadata: {},
      extra: update.extra,
    };
  }

  private async updateDaTag(tag: string): Promise<UpdateJson | null> {
    const emCache = this.porTag.get(tag);
    if (emCache) return emCache;
    const r = await this.download(tag, 'update.json');
    if (r.status === 404) return null;
    if (!r.ok) throw new DomainError('Não foi possível ler a atualização do app.', 'ATUALIZACOES_INDISPONIVEIS', 502);
    const update = updateJsonSchema.parse(await r.json());
    this.porTag.set(tag, update);
    return update;
  }

  /** Conteúdo de um arquivo da atualização (só os listados nela), com cache em memória limitado. */
  async arquivo(tag: string, nome: string): Promise<{ corpo: Buffer; contentType: string } | null> {
    if (!TAG_VALIDA.test(tag)) return null;
    const update = await this.updateDaTag(tag);
    const meta = update && [update.launchAsset, ...update.assets].find((a) => a.name === nome);
    if (!meta) return null;
    const chave = `${tag}/${nome}`;
    const emCache = this.arquivos.get(chave);
    if (emCache) return { corpo: emCache, contentType: meta.contentType };
    const r = await this.download(tag, nome, 60_000);
    if (!r.ok) throw new DomainError('Não foi possível baixar o arquivo da atualização.', 'ATUALIZACOES_INDISPONIVEIS', 502);
    const corpo = Buffer.from(await r.arrayBuffer());
    if (corpo.length <= CACHE_ARQUIVOS_MAX) {
      while (this.bytesCache + corpo.length > CACHE_ARQUIVOS_MAX && this.arquivos.size) {
        const [k, v] = this.arquivos.entries().next().value as [string, Buffer];
        this.arquivos.delete(k);
        this.bytesCache -= v.length;
      }
      this.arquivos.set(chave, corpo);
      this.bytesCache += corpo.length;
    }
    return { corpo, contentType: meta.contentType };
  }
}

/** Corpo multipart/mixed exigido pelo protocolo v1. */
export function respostaMultipart(manifesto: unknown): { boundary: string; corpo: string } {
  const boundary = `mobloc-${crypto.randomUUID()}`;
  const parte = (nome: string, json: unknown) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${nome}"\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(json)}\r\n`;
  return { boundary, corpo: `${parte('manifest', manifesto)}${parte('extensions', { assetRequestHeaders: {} })}--${boundary}--\r\n` };
}
