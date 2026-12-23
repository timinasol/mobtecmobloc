import { createHmac, randomUUID } from 'node:crypto';
import { SignatureProvider, type EnvelopeEnviado, type EnviarEnvelopeInput, type EventoAssinatura } from './signature.provider';
import { normalizarWebhookClicksign } from './clicksign.provider';

/** Provedor simulado com o mesmo formato de webhook da Clicksign (dev/testes). */
export class MockSignatureProvider extends SignatureProvider {
  readonly provider = 'mock';
  readonly webhookSecret = 'mock-clicksign-secret';
  override readonly widgetEndpoint = 'https://sandbox.clicksign.com';
  readonly envelopes = new Map<string, EnviarEnvelopeInput & { documentoId: string; signatarioId: string; status: string; notificacoes: number }>();

  async enviarEnvelope(input: EnviarEnvelopeInput): Promise<EnvelopeEnviado> {
    const envelopeId = randomUUID();
    const documentoId = randomUUID();
    const signatarioId = randomUUID();
    this.envelopes.set(envelopeId, { ...input, documentoId, signatarioId, status: 'running', notificacoes: input.autenticacao === 'navegador' ? 0 : 1 });
    return { envelopeId, documentoId, signatarioId, status: 'running' };
  }

  async reenviarNotificacao(envelopeId: string): Promise<void> {
    const e = this.envelopes.get(envelopeId);
    if (e) e.notificacoes++;
  }

  async baixarAssinado(envelopeId: string): Promise<Buffer> {
    const e = this.envelopes.get(envelopeId);
    if (!e) throw new Error('Envelope inexistente (mock)');
    // PDF "assinado" = original + marca, para o hash mudar.
    return Buffer.concat([e.pdf, Buffer.from(`\n%% assinado via mock em ${new Date().toISOString()}\n`)]);
  }

  async cancelar(envelopeId: string): Promise<void> {
    const e = this.envelopes.get(envelopeId);
    if (e) e.status = 'canceled';
  }

  validarWebhook(rawBody: string, headers: Record<string, string | string[] | undefined>): boolean {
    return String(headers['content-hmac'] ?? '') === `sha256=${createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex')}`;
  }

  normalizarWebhook(body: unknown, rawBody: string): EventoAssinatura | null {
    return normalizarWebhookClicksign(body, rawBody);
  }

  /** Corpo + header de um webhook no formato Clicksign para um envelope criado. */
  webhook(envelopeId: string, evento = 'auto_close', extra: Record<string, unknown> = {}) {
    const e = this.envelopes.get(envelopeId);
    if (!e) throw new Error('Envelope inexistente (mock)');
    const body = JSON.stringify({
      event: { name: evento, data: { account: { key: 'mock' }, ...extra }, occurred_at: new Date().toISOString() },
      document: { key: e.documentoId, metadata: JSON.stringify({ contratoId: e.referencia }) },
    });
    return { body, headers: { 'content-type': 'application/json', 'content-hmac': `sha256=${createHmac('sha256', this.webhookSecret).update(body).digest('hex')}` } };
  }
}
