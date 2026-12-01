import { StorageService, type ArquivoSalvo } from './storage.service';

/** Armazenamento em memória (testes). */
export class MemoryStorageService extends StorageService {
  readonly provider = 'memory';
  readonly arquivos = new Map<string, { body: Buffer; contentType: string }>();

  async put(key: string, body: Buffer, contentType: string): Promise<ArquivoSalvo> {
    this.arquivos.set(key, { body, contentType });
    return { key, tamanhoBytes: body.length, contentType };
  }
  async get(key: string): Promise<Buffer> {
    const a = this.arquivos.get(key);
    if (!a) throw new Error(`Arquivo ${key} não encontrado`);
    return a.body;
  }
  async delete(key: string): Promise<void> {
    this.arquivos.delete(key);
  }
  async signedUrl(key: string): Promise<string> {
    return `memory://${key}`;
  }
  async ping(): Promise<void> {}
}
