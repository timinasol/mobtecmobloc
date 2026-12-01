import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile, access } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { StorageService, type ArquivoSalvo } from './storage.service';

export interface LocalStorageConfig {
  /** Diretório raiz (em produção, um volume Docker incluído no backup). */
  dir: string;
  /** URL pública da API, usada para montar o link de download. */
  publicApiUrl: string;
  /** Segredo das assinaturas dos links. */
  secret: string;
}

/**
 * Armazenamento em disco local — para uma VPS única, sem S3.
 * Os links são `GET /api/v1/arquivos?key&exp&sig` (HMAC-SHA256 com validade).
 */
export class LocalStorageService extends StorageService {
  readonly provider = 'local';
  private readonly raiz: string;

  constructor(private readonly cfg: LocalStorageConfig) {
    super();
    this.raiz = resolve(cfg.dir);
  }

  /** Caminho absoluto da chave; recusa qualquer tentativa de sair da raiz. */
  caminho(key: string): string {
    if (!key || key.includes('\0')) throw new Error('Chave de arquivo inválida');
    const p = resolve(this.raiz, key);
    if (p !== this.raiz && !p.startsWith(this.raiz + sep)) throw new Error('Chave de arquivo inválida');
    return p;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<ArquivoSalvo> {
    const p = this.caminho(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
    await writeFile(`${p}.meta.json`, JSON.stringify({ contentType }));
    return { key, tamanhoBytes: body.length, contentType };
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.caminho(key));
  }

  async contentType(key: string): Promise<string> {
    try {
      const meta = JSON.parse(await readFile(`${this.caminho(key)}.meta.json`, 'utf8')) as { contentType?: string };
      return meta.contentType ?? 'application/octet-stream';
    } catch {
      return 'application/octet-stream';
    }
  }

  async delete(key: string): Promise<void> {
    const p = this.caminho(key);
    await rm(p, { force: true });
    await rm(`${p}.meta.json`, { force: true });
  }

  private assinar(key: string, exp: number): string {
    return createHmac('sha256', this.cfg.secret).update(`${key}\n${exp}`).digest('hex');
  }

  async signedUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const base = this.cfg.publicApiUrl.replace(/\/$/, '');
    const qs = new URLSearchParams({ key, exp: String(exp), sig: this.assinar(key, exp) });
    return `${base}/api/v1/arquivos?${qs.toString()}`;
  }

  /** Valida assinatura e validade de um link gerado por `signedUrl`. */
  verificar(key: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
    const esperado = Buffer.from(this.assinar(key, exp), 'hex');
    const recebido = Buffer.from(sig, 'hex');
    return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
  }

  async ping(): Promise<void> {
    await mkdir(this.raiz, { recursive: true });
    await access(this.raiz);
    const teste = join(this.raiz, '.ping');
    await writeFile(teste, String(Date.now()));
  }
}
