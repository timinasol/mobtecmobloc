/** Porta de armazenamento de arquivos (fotos de vistoria, contratos PDF, documentos). */
export interface ArquivoSalvo {
  key: string;
  tamanhoBytes: number;
  contentType: string;
}

export abstract class StorageService {
  abstract readonly provider: string;
  abstract put(key: string, body: Buffer, contentType: string): Promise<ArquivoSalvo>;
  abstract get(key: string): Promise<Buffer>;
  abstract delete(key: string): Promise<void>;
  /** URL temporária para download/visualização. */
  abstract signedUrl(key: string, expiresInSeconds?: number): Promise<string>;
  abstract ping(): Promise<void>;
}
