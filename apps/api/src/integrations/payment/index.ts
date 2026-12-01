import type { Env } from '@/config/env';
import { MockPaymentGateway } from './mock.gateway';
import { PagarmeGateway } from './pagarme.gateway';
import type { PaymentGateway } from './payment.gateway';

export * from './payment.gateway';
export * from './payment.types';
export { MockPaymentGateway } from './mock.gateway';
export { PagarmeGateway } from './pagarme.gateway';

export function createPaymentGateway(env: Env): PaymentGateway {
  if (env.PAYMENT_PROVIDER === 'pagarme') {
    if (!env.PAGARME_SECRET_KEY) throw new Error('PAGARME_SECRET_KEY é obrigatório para PAYMENT_PROVIDER=pagarme');
    return new PagarmeGateway({
      baseUrl: env.PAGARME_BASE_URL,
      secretKey: env.PAGARME_SECRET_KEY,
      webhookUser: env.PAGARME_WEBHOOK_USER,
      webhookPassword: env.PAGARME_WEBHOOK_PASSWORD,
      timeoutMs: env.PAGARME_TIMEOUT_MS,
    });
  }
  return new MockPaymentGateway();
}
