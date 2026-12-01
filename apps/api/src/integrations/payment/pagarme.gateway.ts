import { timingSafeEqual } from 'node:crypto';
import { PaymentGateway, PaymentGatewayError } from './payment.gateway';
import type {
  CartaoGateway,
  ClienteGateway,
  CobrancaCriada,
  CriarCobrancaInput,
  EstornoResultado,
  EventoPagamento,
  StatusCobranca,
} from './payment.types';
import { CircuitBreaker, HttpStatusError, withRetry } from '../tracker/http-resilience';

export interface PagarmeConfig {
  baseUrl: string; // https://api.pagar.me/core/v5
  secretKey: string;
  webhookUser?: string;
  webhookPassword?: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

/**
 * Adapter Pagar.me — API Core v5.
 * Referência: https://docs.pagar.me/reference
 *
 * Autenticação: Basic Auth com a chave secreta como usuário e senha vazia.
 * Pontos a confirmar na sua conta estão marcados com `TODO(pagarme)`.
 */
export class PagarmeGateway extends PaymentGateway {
  readonly provider = 'pagarme';
  private readonly breaker = new CircuitBreaker(5, 30_000);
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly cfg: PagarmeConfig) {
    super();
    this.fetchImpl = cfg.fetchImpl ?? fetch;
  }

  private async request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const url = `${this.cfg.baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
    const call = async () => {
      const res = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.cfg.secretKey}:`).toString('base64')}`,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          // TODO(pagarme): confirmar suporte a header de idempotência na sua conta; o `code` do pedido também identifica a cobrança.
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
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
      // POST de cobrança não é repetido automaticamente (evita cobrança dupla); GET/DELETE sim.
      const retries = method === 'POST' ? 0 : 2;
      return await this.breaker.exec(() => withRetry(call, { retries }));
    } catch (err) {
      if (err instanceof HttpStatusError) {
        throw new PaymentGatewayError(mensagemErroPagarme(err.body) ?? `Pagar.me HTTP ${err.status}`, err.status, err.body);
      }
      throw new PaymentGatewayError(`Falha de comunicação com a Pagar.me: ${(err as Error).message}`);
    }
  }

  // ─── Clientes ─────────────────────────────────────────────

  private toCustomer(c: ClienteGateway) {
    const tel = (c.telefone ?? '').replace(/\D/g, '');
    return {
      name: c.nome,
      email: c.email,
      code: c.referencia,
      document: c.cpf.replace(/\D/g, ''),
      document_type: 'CPF',
      type: 'individual',
      ...(tel.length >= 10
        ? { phones: { mobile_phone: { country_code: '55', area_code: tel.slice(0, 2), number: tel.slice(2) } } }
        : {}),
      ...(c.endereco
        ? {
            address: {
              line_1: `${c.endereco.numero}, ${c.endereco.logradouro}, ${c.endereco.bairro}`,
              line_2: c.endereco.complemento ?? undefined,
              zip_code: c.endereco.cep.replace(/\D/g, ''),
              city: c.endereco.cidade,
              state: c.endereco.uf,
              country: 'BR',
            },
          }
        : {}),
    };
  }

  async upsertCliente(cliente: ClienteGateway, gatewayCustomerId?: string | null): Promise<string> {
    if (gatewayCustomerId) {
      // TODO(pagarme): confirmar PUT /customers/{id} (atualização de cliente) na sua versão da API.
      await this.request('PUT', `customers/${gatewayCustomerId}`, this.toCustomer(cliente));
      return gatewayCustomerId;
    }
    const r = await this.request<{ id: string }>('POST', 'customers', this.toCustomer(cliente));
    return r.id;
  }

  // ─── Cobranças ────────────────────────────────────────────

  async criarCobranca(input: CriarCobrancaInput): Promise<CobrancaCriada> {
    const payment = (() => {
      switch (input.metodo) {
        case 'PIX':
          return { payment_method: 'pix', pix: { expires_in: input.pixExpiraEmSegundos ?? 86_400 } };
        case 'BOLETO':
          return {
            payment_method: 'boleto',
            boleto: {
              instructions: 'Não receber após o vencimento. Locação Mobloc.',
              due_at: input.vencimento.toISOString(),
              // TODO(pagarme): confirmar `type` (DM/BDP) e regras de multa/juros desejadas.
            },
          };
        case 'CARTAO':
          return {
            payment_method: 'credit_card',
            credit_card: {
              installments: input.parcelas ?? 1,
              statement_descriptor: 'MOBLOC',
              operation_type: 'auth_and_capture',
              ...(input.gatewayCardId ? { card_id: input.gatewayCardId } : { card_token: input.cardToken }),
            },
          };
      }
    })();

    const body = {
      code: input.referencia,
      items: [{ amount: input.valorCentavos, description: input.descricao.slice(0, 255), quantity: 1, code: input.referencia }],
      ...(input.gatewayCustomerId ? { customer_id: input.gatewayCustomerId } : { customer: this.toCustomer(input.cliente) }),
      payments: [payment],
      metadata: { pagamentoId: input.referencia, ...(input.metadata ?? {}) },
    };

    const order = await this.request<PagarmeOrder>('POST', 'orders', body, input.referencia);
    return this.mapOrder(order);
  }

  private mapOrder(order: PagarmeOrder): CobrancaCriada {
    const charge = order.charges?.[0];
    const tx = charge?.last_transaction ?? {};
    const status = mapStatus(charge?.status ?? order.status);
    const out: CobrancaCriada = {
      gatewayOrderId: order.id,
      gatewayChargeId: charge?.id ?? null,
      status,
      raw: order,
      mensagem: tx.acquirer_message ?? tx.gateway_response?.errors?.[0]?.message,
    };
    if (charge?.payment_method === 'pix') {
      out.pix = { qrCode: tx.qr_code ?? '', qrCodeUrl: tx.qr_code_url ?? null, expiraEm: tx.expires_at ? new Date(tx.expires_at) : null };
    }
    if (charge?.payment_method === 'boleto') {
      out.boleto = { url: tx.url ?? null, linhaDigitavel: tx.line ?? null, pdf: tx.pdf ?? null };
    }
    if (charge?.payment_method === 'credit_card') {
      out.cartao = { bandeira: tx.card?.brand, ultimos4: tx.card?.last_four_digits, gatewayCardId: tx.card?.id };
    }
    return out;
  }

  async estornar(gatewayChargeId: string, valorCentavos?: number): Promise<EstornoResultado> {
    // DELETE /charges/{charge_id} cancela/estorna; com `amount`, estorno parcial.
    const raw = await this.request<PagarmeCharge>(
      'DELETE',
      `charges/${gatewayChargeId}`,
      valorCentavos ? { amount: valorCentavos } : undefined,
    );
    const status = mapStatus(raw?.status);
    return { sucesso: status === 'ESTORNADO' || status === 'CANCELADO', status, raw };
  }

  async consultarCobranca(gatewayChargeId: string) {
    const c = await this.request<PagarmeCharge>('GET', `charges/${gatewayChargeId}`);
    return {
      status: mapStatus(c.status),
      valorPagoCentavos: c.paid_amount ?? null,
      pagoEm: c.paid_at ? new Date(c.paid_at) : null,
      raw: c,
    };
  }

  // ─── Cartões ──────────────────────────────────────────────

  async salvarCartao(gatewayCustomerId: string, cardToken: string): Promise<CartaoGateway> {
    // TODO(pagarme): confirmar criação de cartão por token — POST /customers/{id}/cards com { token }.
    const c = await this.request<PagarmeCard>('POST', `customers/${gatewayCustomerId}/cards`, { token: cardToken });
    return { gatewayCardId: c.id, bandeira: c.brand, ultimos4: c.last_four_digits, validadeMes: c.exp_month, validadeAno: c.exp_year };
  }

  async removerCartao(gatewayCustomerId: string, gatewayCardId: string): Promise<void> {
    await this.request('DELETE', `customers/${gatewayCustomerId}/cards/${gatewayCardId}`);
  }

  // ─── Webhook ──────────────────────────────────────────────

  validarWebhook(headers: Record<string, string | string[] | undefined>): boolean {
    // TODO(pagarme): a Pagar.me v5 permite configurar usuário/senha (Basic Auth) na URL do webhook
    // pelo Dashboard. Confirme se a sua conta também oferece assinatura (header) e troque aqui se preferir.
    if (!this.cfg.webhookUser || !this.cfg.webhookPassword) return false;
    const auth = String(headers.authorization ?? '');
    if (!auth.startsWith('Basic ')) return false;
    const esperado = Buffer.from(`${this.cfg.webhookUser}:${this.cfg.webhookPassword}`);
    const recebido = Buffer.from(Buffer.from(auth.slice(6), 'base64').toString());
    return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
  }

  normalizarWebhook(body: unknown): EventoPagamento | null {
    return normalizarWebhookPagarme(body);
  }
}

// ─── Tipos parciais da API Pagar.me v5 ─────────────────────────

interface PagarmeTransaction {
  qr_code?: string;
  qr_code_url?: string;
  expires_at?: string;
  url?: string;
  line?: string;
  pdf?: string;
  acquirer_message?: string;
  gateway_response?: { errors?: Array<{ message?: string }> };
  card?: { id?: string; brand?: string; last_four_digits?: string };
}
interface PagarmeCharge {
  id: string;
  code?: string;
  status?: string;
  payment_method?: string;
  amount?: number;
  paid_amount?: number;
  paid_at?: string;
  order?: { id?: string; code?: string };
  metadata?: Record<string, string>;
  last_transaction?: PagarmeTransaction;
}
interface PagarmeOrder {
  id: string;
  code?: string;
  status?: string;
  charges?: PagarmeCharge[];
  metadata?: Record<string, string>;
}
interface PagarmeCard {
  id: string;
  brand?: string;
  last_four_digits?: string;
  exp_month?: number;
  exp_year?: number;
}

/** Status de charge/order da Pagar.me → status interno. */
export function mapStatus(s: string | undefined): StatusCobranca {
  switch (s) {
    case 'paid':
      return 'PAGO';
    case 'pending':
    case 'waiting_payment':
      return 'PENDENTE';
    case 'processing':
    case 'authorized_pending_capture':
      return 'PROCESSANDO';
    case 'failed':
    case 'not_authorized':
    case 'with_error':
      return 'FALHOU';
    case 'refunded':
    case 'chargedback':
      return 'ESTORNADO';
    case 'canceled':
    case 'voided':
      return 'CANCELADO';
    default:
      return 'PENDENTE';
  }
}

function mensagemErroPagarme(body: unknown): string | undefined {
  if (body && typeof body === 'object' && 'message' in body) return String((body as { message: unknown }).message);
  return undefined;
}

/**
 * Webhook Pagar.me v5: `{ id, type, created_at, data }`, onde `data` é a charge
 * (eventos `charge.*`) ou o pedido (eventos `order.*`).
 */
export function normalizarWebhookPagarme(body: unknown): EventoPagamento | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { id?: string; type?: string; data?: Record<string, unknown> };
  if (!b.id || !b.type || !b.data) return null;
  const tipo = b.type;
  if (!tipo.startsWith('charge.') && !tipo.startsWith('order.')) return null;

  let charge: PagarmeCharge | undefined;
  let orderId: string | null = null;
  let referencia: string | null = null;
  if (tipo.startsWith('charge.')) {
    charge = b.data as unknown as PagarmeCharge;
    orderId = charge.order?.id ?? null;
    referencia = charge.metadata?.pagamentoId ?? charge.order?.code ?? charge.code ?? null;
  } else {
    const order = b.data as unknown as PagarmeOrder;
    charge = order.charges?.[0];
    orderId = order.id;
    referencia = order.metadata?.pagamentoId ?? order.code ?? null;
  }
  const status = charge ? mapStatus(charge.status) : mapStatus((b.data as { status?: string }).status);
  return {
    eventId: b.id,
    tipo,
    gatewayOrderId: orderId,
    gatewayChargeId: charge?.id ?? null,
    status,
    valorPagoCentavos: charge?.paid_amount ?? null,
    pagoEm: charge?.paid_at ? new Date(charge.paid_at) : null,
    referencia,
    raw: body,
  };
}
