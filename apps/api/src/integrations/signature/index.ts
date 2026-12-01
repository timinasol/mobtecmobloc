import type { Env } from '@/config/env';
import { ClicksignProvider } from './clicksign.provider';
import { MockSignatureProvider } from './mock.provider';
import type { SignatureProvider } from './signature.provider';

export * from './signature.provider';
export { ClicksignProvider } from './clicksign.provider';
export { MockSignatureProvider } from './mock.provider';

/** `null` = assinatura interna (no próprio app). */
export function createSignatureProvider(env: Env): SignatureProvider | null {
  if (env.SIGNATURE_PROVIDER === 'clicksign') {
    if (!env.CLICKSIGN_ACCESS_TOKEN) throw new Error('CLICKSIGN_ACCESS_TOKEN é obrigatório para SIGNATURE_PROVIDER=clicksign');
    return new ClicksignProvider({ baseUrl: env.CLICKSIGN_BASE_URL, accessToken: env.CLICKSIGN_ACCESS_TOKEN, webhookSecret: env.CLICKSIGN_WEBHOOK_SECRET, timeoutMs: env.CLICKSIGN_TIMEOUT_MS });
  }
  if (env.SIGNATURE_PROVIDER === 'mock') return new MockSignatureProvider();
  return null;
}
