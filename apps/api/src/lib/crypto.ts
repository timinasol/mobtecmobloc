import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** SHA-256 em hex (evidência de integridade de contratos e documentos). */
export function sha256(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Criptografia AES-256-GCM de documentos pessoais (LGPD).
 * Formato: [12 bytes IV][16 bytes tag][ciphertext].
 */
export class DocumentCipher {
  private readonly key: Buffer;

  constructor(keyBase64?: string) {
    // Em dev/teste sem chave, usa uma chave derivada fixa (NUNCA em produção — o env exige a chave lá).
    this.key = keyBase64 ? Buffer.from(keyBase64, 'base64') : createHash('sha256').update('mobloc-dev-key').digest();
    if (this.key.length !== 32) throw new Error('DOCUMENT_ENCRYPTION_KEY deve ter 32 bytes (base64)');
  }

  encrypt(plain: Buffer): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), enc]);
  }

  decrypt(payload: Buffer): Buffer {
    const iv = payload.subarray(0, 12);
    const tag = payload.subarray(12, 28);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]);
  }
}

/** Decodifica imagem base64 (aceita data URL). */
export function decodeBase64Image(input: string): { buffer: Buffer; contentType: string } {
  const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(input);
  const contentType = m?.[1] ?? 'image/png';
  return { buffer: Buffer.from(m?.[2] ?? input, 'base64'), contentType };
}
