/**
 * Porta (Ports & Adapters) para assinatura eletrônica por provedor externo.
 * Implementações: ClicksignProvider (produção) e MockSignatureProvider (dev/testes).
 * `SIGNATURE_PROVIDER=interno` dispensa o provedor: o cliente assina no próprio app (fluxo nativo).
 */
/** Como o cliente recebe e autentica a assinatura: token por canal ou dentro do app (widget embutido). */
export type AutenticacaoAssinatura = 'email' | 'whatsapp' | 'sms' | 'navegador';

export interface SignatarioInput {
  nome: string;
  email: string;
  cpf?: string | null; // somente dígitos
  telefone?: string | null; // somente dígitos com DDD
  dataNascimento?: Date | null;
}

export interface EnviarEnvelopeInput {
  /** Nosso contratoId — volta nos webhooks via metadata. */
  referencia: string;
  nome: string;
  pdf: Buffer;
  nomeArquivo: string;
  signatario: SignatarioInput;
  /** Canal de autenticação do signatário (token). */
  autenticacao: AutenticacaoAssinatura;
  prazo: Date;
}

export interface EnvelopeEnviado {
  envelopeId: string;
  documentoId: string;
  signatarioId: string;
  status: string;
  raw?: unknown;
}

export type StatusAssinaturaExterna = 'ASSINADO' | 'ASSINATURA_PARCIAL' | 'RECUSADO' | 'CANCELADO' | 'EXPIRADO' | null;

export interface EventoAssinatura {
  /** Identificador estável do evento (para idempotência). */
  eventId: string;
  nome: string;
  status: StatusAssinaturaExterna;
  envelopeId: string | null;
  documentoId: string | null;
  referencia: string | null;
  motivo?: string | null;
  raw: unknown;
}

export abstract class SignatureProvider {
  abstract readonly provider: string;
  /** Endereço do widget de assinatura embutida (Clicksign: app ou sandbox). `null` = o provedor não tem widget. */
  readonly widgetEndpoint: string | null = null;
  /** Cria envelope + documento + signatário + requisitos, ativa e notifica o signatário. */
  abstract enviarEnvelope(input: EnviarEnvelopeInput): Promise<EnvelopeEnviado>;
  /** Reenvia a notificação (e-mail/WhatsApp) ao signatário. */
  abstract reenviarNotificacao(envelopeId: string): Promise<void>;
  /** Baixa o PDF final assinado (com a trilha de evidências do provedor). */
  abstract baixarAssinado(envelopeId: string, documentoId: string): Promise<Buffer>;
  /** Cancela a assinatura (ex.: locação cancelada). */
  abstract cancelar(envelopeId: string, documentoId: string | null): Promise<void>;
  /** Valida a autenticidade do webhook (HMAC sobre o corpo bruto). */
  abstract validarWebhook(rawBody: string, headers: Record<string, string | string[] | undefined>): boolean;
  /** Converte o webhook no evento interno; `null` = evento irrelevante. */
  abstract normalizarWebhook(body: unknown, rawBody: string): EventoAssinatura | null;
}

export class SignatureProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'SignatureProviderError';
  }
}
