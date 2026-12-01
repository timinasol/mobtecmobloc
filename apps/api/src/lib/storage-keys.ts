import { randomUUID } from 'node:crypto';

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};

export const TIPOS_PERMITIDOS = Object.keys(EXT);

/** Chave padronizada no storage: `<tenant>/<pasta>/<aaaa-mm>/<uuid>.<ext>`. */
export function gerarStorageKey(tenantId: string, pasta: string, contentType: string): string {
  const ext = EXT[contentType] ?? 'bin';
  const mes = new Date().toISOString().slice(0, 7);
  return `${tenantId}/${pasta}/${mes}/${randomUUID()}.${ext}`;
}

/** Garante que uma chave enviada pelo cliente pertence ao tenant (evita referenciar arquivo de outro tenant). */
export function chaveDoTenant(key: string, tenantId: string): boolean {
  return key.startsWith(`${tenantId}/`) && !key.includes('..');
}
