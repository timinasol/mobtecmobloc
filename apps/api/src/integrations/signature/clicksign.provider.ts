import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { CircuitBreaker, HttpStatusError, withRetry } from '../tracker/http-resilience';
import {
  SignatureProvider,
  SignatureProviderError,
  type EnvelopeEnviado,
  type EnviarEnvelopeInput,
  type EventoAssinatura,
  type StatusAssinaturaExterna,
} from './signature.provider';

export interface ClicksignConfig {
  /** Sandbox: https://sandbox.clicksign.com/api/v3 · Produção: https://app.clicksign.com/api/v3 */
  baseUrl: string;
  accessToken: string;
  /** Segredo HMAC do webhook (exibido ao cadastrar o webhook na Clicksign). */
  webhookSecret?: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

interface JsonApi<T> {
  data: { id: string; type: string; attributes: T; links?: Record<string, unknown> };
}

/**
 * Adapter Clicksign — API v3 (envelopes). Referência: https://developers.clicksign.com
 * Autenticação: header `Authorization` com o access token, SEM prefixo "Bearer".
 * Corpo/resposta em JSON:API (`application/vnd.api+json`).
 * Pontos a confirmar na sua conta: `TODO(clicksign)`.
 */
export class ClicksignProvider extends SignatureProvider {
  readonly provider = 'clicksign';
  private readonly breaker = new CircuitBreaker(5, 30_000);
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly cfg: ClicksignConfig) {
    super();
    this.fetchImpl = cfg.fetchImpl ?? fetch;
  }

  private async request<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const url = `${this.cfg.baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
    const call = async () => {
      const res = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: this.cfg.accessToken,
          Accept: 'application/vnd.api+json',
          ...(body !== undefined ? { 'Content-Type': 'application/vnd.api+json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.cfg.timeoutMs),
      });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      if (!res.ok) throw new HttpStatusError(res.status, parsed);
      return parsed as T;
    };
    try {
      // Criações não são repetidas automaticamente (evita envelopes duplicados).
      return await this.breaker.exec(() => withRetry(call, { retries: method === 'GET' ? 2 : 0 }));
    } catch (err) {
      if (err instanceof HttpStatusError) {
        throw new SignatureProviderError(mensagemErro(err.body) ?? `Clicksign HTTP ${err.status}`, err.status, err.body);
      }
      throw new SignatureProviderError(`Falha de comunicação com a Clicksign: ${(err as Error).message}`);
    }
  }

  async enviarEnvelope(input: EnviarEnvelopeInput): Promise<EnvelopeEnviado> {
    // 1. Envelope
    // TODO(clicksign): confirmar atributos opcionais do envelope (locale, auto_close, remind_interval, deadline_at) na sua conta.
    const envelope = await this.request<JsonApi<{ status: string }>>('POST', 'envelopes', {
      data: {
        type: 'envelopes',
        attributes: { name: input.nome, locale: 'pt-BR', auto_close: true, remind_interval: 3, deadline_at: input.prazo.toISOString() },
      },
    });
    const envelopeId = envelope.data.id;

    // 2. Documento (PDF em base64 com prefixo data URI) + metadata com o nosso contratoId
    const documento = await this.request<JsonApi<{ filename: string }>>('POST', `envelopes/${envelopeId}/documents`, {
      data: {
        type: 'documents',
        attributes: {
          filename: input.nomeArquivo,
          content_base64: `data:application/pdf;base64,${input.pdf.toString('base64')}`,
          metadata: JSON.stringify({ contratoId: input.referencia }),
        },
      },
    });
    const documentoId = documento.data.id;

    // 3. Signatário
    const s = input.signatario;
    const cpf = s.cpf?.replace(/\D/g, '');
    const signatario = await this.request<JsonApi<{ name: string }>>('POST', `envelopes/${envelopeId}/signers`, {
      data: {
        type: 'signers',
        attributes: {
          name: s.nome,
          email: s.email,
          ...(s.telefone ? { phone_number: s.telefone.replace(/\D/g, '') } : {}),
          ...(s.dataNascimento ? { birthday: s.dataNascimento.toISOString().slice(0, 10) } : {}),
          has_documentation: !!cpf,
          ...(cpf ? { documentation: `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}` } : {}),
          location_required_enabled: true,
          refusable: true,
          communicate_events: {
            signature_request: input.autenticacao === 'whatsapp' ? 'whatsapp' : 'email',
            signature_reminder: 'email',
            document_signed: 'email',
          },
        },
      },
    });
    const signatarioId = signatario.data.id;

    // 4. Requisitos: qualificação (assinar como parte) + autenticação (token por e-mail/WhatsApp/SMS)
    const rel = {
      document: { data: { type: 'documents', id: documentoId } },
      signer: { data: { type: 'signers', id: signatarioId } },
    };
    await this.request('POST', `envelopes/${envelopeId}/requirements`, { data: { type: 'requirements', attributes: { action: 'agree', role: 'sign' }, relationships: rel } });
    await this.request('POST', `envelopes/${envelopeId}/requirements`, { data: { type: 'requirements', attributes: { action: 'provide_evidence', auth: input.autenticacao }, relationships: rel } });

    // 5. Ativa e 6. notifica
    const ativo = await this.request<JsonApi<{ status: string }>>('PATCH', `envelopes/${envelopeId}`, {
      data: { id: envelopeId, type: 'envelopes', attributes: { status: 'running' } },
    });
    await this.reenviarNotificacao(envelopeId);
    return { envelopeId, documentoId, signatarioId, status: ativo.data.attributes.status ?? 'running' };
  }

  async reenviarNotificacao(envelopeId: string): Promise<void> {
    await this.request('POST', `envelopes/${envelopeId}/notifications`, { data: { type: 'notifications', attributes: {} } });
  }

  async baixarAssinado(envelopeId: string, documentoId: string): Promise<Buffer> {
    // TODO(clicksign): confirmar o campo do link do arquivo assinado em GET /envelopes/{id}/documents/{id}
    // (esperado em data.links.files.signed; o download vem de clicksign-content-*.s3.amazonaws.com).
    const doc = await this.request<{ data: { links?: { files?: { signed?: string; original?: string } } } }>('GET', `envelopes/${envelopeId}/documents/${documentoId}`);
    const url = doc.data.links?.files?.signed;
    if (!url) throw new SignatureProviderError('Documento assinado ainda não disponível na Clicksign');
    const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(this.cfg.timeoutMs * 2) });
    if (!res.ok) throw new SignatureProviderError(`Falha ao baixar o documento assinado (HTTP ${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async cancelar(envelopeId: string): Promise<void> {
    // TODO(clicksign): confirmar se o cancelamento é via PATCH status "canceled" ou DELETE do envelope em rascunho.
    await this.request('PATCH', `envelopes/${envelopeId}`, { data: { id: envelopeId, type: 'envelopes', attributes: { status: 'canceled' } } });
  }

  validarWebhook(rawBody: string, headers: Record<string, string | string[] | undefined>): boolean {
    // TODO(clicksign): confirmar o header do HMAC (esperado `Content-Hmac: sha256=<hex>` = HMAC-SHA256 do corpo bruto com o segredo do webhook).
    if (!this.cfg.webhookSecret) return false;
    const recebido = String(headers['content-hmac'] ?? '').replace(/^sha256=/, '');
    const esperado = createHmac('sha256', this.cfg.webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(recebido);
    const b = Buffer.from(esperado);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  normalizarWebhook(body: unknown, rawBody: string): EventoAssinatura | null {
    return normalizarWebhookClicksign(body, rawBody);
  }
}

function mensagemErro(body: unknown): string | undefined {
  if (body && typeof body === 'object' && 'errors' in body) {
    const e = (body as { errors?: Array<{ detail?: string; title?: string }> }).errors?.[0];
    return e?.detail ?? e?.title;
  }
  return undefined;
}

const STATUS_POR_EVENTO: Record<string, StatusAssinaturaExterna> = {
  sign: 'ASSINATURA_PARCIAL',
  auto_close: 'ASSINADO',
  close: 'ASSINADO',
  document_closed: 'ASSINADO',
  refusal: 'RECUSADO',
  cancel: 'CANCELADO',
  deadline: 'EXPIRADO',
};

/**
 * Webhook Clicksign: `{ event: { name, data, occurred_at }, document: {...} | [...] }`.
 * O contrato é localizado pelo id do documento (`document.key`), pelo envelope ou pela `metadata.contratoId`.
 * TODO(clicksign): confirmar com um webhook real da API v3 os campos do documento/envelope no payload.
 */
export function normalizarWebhookClicksign(body: unknown, rawBody: string): EventoAssinatura | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { event?: { name?: string; data?: Record<string, unknown> }; document?: unknown; envelope?: { id?: string; key?: string } };
  const nome = b.event?.name;
  if (!nome || !(nome in STATUS_POR_EVENTO)) return null;
  const docs = Array.isArray(b.document) ? b.document : b.document ? [b.document] : [];
  const doc = (docs[0] ?? {}) as { key?: string; id?: string; envelope_key?: string; envelope_id?: string; metadata?: unknown };
  let metadata: Record<string, unknown> = {};
  if (typeof doc.metadata === 'string') {
    try {
      metadata = JSON.parse(doc.metadata) as Record<string, unknown>;
    } catch {
      /* ignora */
    }
  } else if (doc.metadata && typeof doc.metadata === 'object') metadata = doc.metadata as Record<string, unknown>;
  const motivo = (b.event?.data as { reason?: string } | undefined)?.reason ?? null;
  return {
    eventId: `clicksign:${createHash('sha256').update(rawBody).digest('hex')}`,
    nome,
    status: STATUS_POR_EVENTO[nome] ?? null,
    envelopeId: b.envelope?.id ?? b.envelope?.key ?? doc.envelope_id ?? doc.envelope_key ?? null,
    documentoId: doc.key ?? doc.id ?? null,
    referencia: typeof metadata.contratoId === 'string' ? metadata.contratoId : null,
    motivo,
    raw: body,
  };
}
