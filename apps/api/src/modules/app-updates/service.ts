import { z } from 'zod';
import { DomainError } from '@/lib/errors';

/**
 * Servidor próprio de atualizações do app (protocolo Expo Updates v1), sem conta no Expo.
 *
 * O workflow `app-update.yml` exporta o bundle do app a cada mudança na main e publica uma release
 * no GitHub (`app-update-<plataforma>-<runtime>-<sha>`) com os arquivos e um `update.json`.
 * Aqui escolhemos a release mais nova da plataforma/runtime do aparelho, montamos o manifesto e
 * repassamos os arquivos (proxy) — o app só conversa com a API.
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

const releaseSchema = z.object({
  id: z.number(),
  tag_name: z.string(),
  draft: z.boolean(),
  created_at: z.string(),
  assets: z.array(z.object({ name: z.string(), browser_download_url: z.string().url(), size: z.number() })),
});
type Release = z.infer<typeof releaseSchema>;

export const PREFIXO_TAG = 'app-update-';
const LISTA_TTL_MS = 2 * 60 * 1000;
const CACHE_ARQUIVOS_MAX = 64 * 1024 * 1024;

export class AtualizacoesAppService {
  private lista: { em: number; releases: Release[] } | null = null;
  private readonly updates = new Map<number, UpdateJson>();
  private readonly arquivos = new Map<string, Buffer>();
  private bytesCache = 0;

  constructor(
    private readonly repo: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async releases(): Promise<Release[]> {
    if (this.lista && Date.now() - this.lista.em < LISTA_TTL_MS) return this.lista.releases;
    try {
      const r = await this.fetchFn(`https://api.github.com/repos/${this.repo}/releases?per_page=50`, {
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'mobloc-api' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      const releases = z.array(releaseSchema).parse(await r.json()).filter((x) => !x.draft && x.tag_name.startsWith(PREFIXO_TAG));
      this.lista = { em: Date.now(), releases };
      return releases;
    } catch (e) {
      // GitHub fora do ar: segue com a última lista conhecida.
      if (this.lista) return this.lista.releases;
      throw new DomainError('Não foi possível consultar as atualizações do app.', 'ATUALIZACOES_INDISPONIVEIS', 502, { causa: e instanceof Error ? e.message : String(e) });
    }
  }

  /** Release mais nova para a plataforma e runtime do aparelho (ou null). */
  async maisRecente(platform: string, runtimeVersion: string): Promise<{ release: Release; update: UpdateJson } | null> {
    const prefixo = `${PREFIXO_TAG}${platform}-${runtimeVersion}-`;
    const candidatas = (await this.releases())
      .filter((r) => r.tag_name.startsWith(prefixo) && r.assets.some((a) => a.name === 'update.json'))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const release = candidatas[0];
    if (!release) return null;
    const update = await this.lerUpdate(release);
    if (!update || update.platform !== platform || update.runtimeVersion !== runtimeVersion) return null;
    return { release, update };
  }

  /** Manifesto no formato do protocolo Expo Updates. */
  manifesto(release: Release, update: UpdateJson, baseUrl: string) {
    const url = (nome: string) => `${baseUrl}/${release.id}/${nome}`;
    const asset = ({ name, ...a }: UpdateJson['launchAsset']) => ({ ...a, url: url(name) });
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

  /** Conteúdo de um arquivo da release (com cache em memória limitado). */
  async arquivo(releaseId: number, nome: string): Promise<{ corpo: Buffer; contentType: string } | null> {
    const chave = `${releaseId}/${nome}`;
    const update = this.updates.get(releaseId) ?? (await this.updateDaRelease(releaseId));
    const meta = update && [update.launchAsset, ...update.assets].find((a) => a.name === nome);
    if (!meta) return null;
    const emCache = this.arquivos.get(chave);
    if (emCache) return { corpo: emCache, contentType: meta.contentType };
    const release = (await this.releases()).find((r) => r.id === releaseId);
    const ref = release?.assets.find((a) => a.name === nome);
    if (!ref) return null;
    const r = await this.fetchFn(ref.browser_download_url, { headers: { 'user-agent': 'mobloc-api' }, signal: AbortSignal.timeout(60_000) });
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

  private async lerUpdate(release: Release): Promise<UpdateJson | null> {
    const emCache = this.updates.get(release.id);
    if (emCache) return emCache;
    const ref = release.assets.find((a) => a.name === 'update.json');
    if (!ref) return null;
    const r = await this.fetchFn(ref.browser_download_url, { headers: { 'user-agent': 'mobloc-api' }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new DomainError('Não foi possível ler a atualização do app.', 'ATUALIZACOES_INDISPONIVEIS', 502);
    const update = updateJsonSchema.parse(await r.json());
    this.updates.set(release.id, update);
    return update;
  }

  private async updateDaRelease(releaseId: number): Promise<UpdateJson | null> {
    const release = (await this.releases()).find((r) => r.id === releaseId);
    return release ? this.lerUpdate(release) : null;
  }
}

/** Corpo multipart/mixed exigido pelo protocolo v1. */
export function respostaMultipart(manifesto: unknown): { boundary: string; corpo: string } {
  const boundary = `mobloc-${crypto.randomUUID()}`;
  const parte = (nome: string, json: unknown) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${nome}"\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(json)}\r\n`;
  return { boundary, corpo: `${parte('manifest', manifesto)}${parte('extensions', { assetRequestHeaders: {} })}--${boundary}--\r\n` };
}
