import type {
  CartaoGateway,
  ClienteGateway,
  CobrancaCriada,
  CriarCobrancaInput,
  EstornoResultado,
  EventoPagamento,
  StatusCobranca,
} from './payment.types';

/**
 * Porta (Ports & Adapters) do gateway de pagamento.
 * Implementações: PagarmeGateway (produção) e MockPaymentGateway (dev/testes).
 * Escolha via env `PAYMENT_PROVIDER=pagarme|mock`.
 *
 * Regra de ouro: dados de cartão NUNCA passam pela API — o app/painel tokeniza
 * com a chave pública do gateway e envia só o `cardToken`.
 */
export abstract class PaymentGateway {
  abstract readonly provider: string;

  /** Cria (ou atualiza) o cliente no gateway e retorna o ID dele. */
  abstract upsertCliente(cliente: ClienteGateway, gatewayCustomerId?: string | null): Promise<string>;

  /** Cria uma cobrança PIX, boleto ou cartão. */
  abstract criarCobranca(input: CriarCobrancaInput): Promise<CobrancaCriada>;

  /** Cancela (antes do pagamento) ou estorna (depois) uma cobrança. */
  abstract estornar(gatewayChargeId: string, valorCentavos?: number): Promise<EstornoResultado>;

  /** Consulta o status atual (conciliação). */
  abstract consultarCobranca(
    gatewayChargeId: string,
  ): Promise<{ status: StatusCobranca; valorPagoCentavos: number | null; pagoEm: Date | null; raw: unknown }>;

  /** Salva um cartão tokenizado no cliente do gateway. */
  abstract salvarCartao(gatewayCustomerId: string, cardToken: string): Promise<CartaoGateway>;

  /** Remove um cartão salvo. */
  abstract removerCartao(gatewayCustomerId: string, gatewayCardId: string): Promise<void>;

  /** Valida a autenticidade do webhook (Basic Auth / assinatura). */
  abstract validarWebhook(headers: Record<string, string | string[] | undefined>): boolean;

  /** Converte o corpo do webhook para o evento interno. `null` = evento irrelevante. */
  abstract normalizarWebhook(body: unknown): EventoPagamento | null;
}

export class PaymentGatewayError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'PaymentGatewayError';
  }
}
