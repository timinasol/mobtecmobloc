/**
 * Cielo Smart — integração remota pela API Order Manager.
 * Referência: https://docs.cielo.com.br/cielo-smart/reference/ambientes-sandbox-e-producao
 *
 * - Ambientes: sandbox `https://api.cielo.com.br/sandbox-lio/order-management/v1`,
 *   produção `https://api.cielo.com.br/order-management/v1`.
 * - Toda chamada leva os headers `client-id`, `access-token` e `merchant-id`.
 * - Valores em centavos. O pedido criado como ENTERED vai na hora para o app "Pedidos" da maquininha
 *   (ou só para o terminal de `terminal_number`, modelos L400, L300 V4 e N950U).
 * - Sandbox não chega a um terminal físico: lá o pagamento é simulado com POST /orders/{id}/transactions.
 */
export const CIELO_ORDER_MANAGER_URL = {
  producao: 'https://api.cielo.com.br/order-management/v1',
  sandbox: 'https://api.cielo.com.br/sandbox-lio/order-management/v1',
} as const;

export interface CieloSmartConfig {
  ambiente: 'producao' | 'sandbox';
  clientId: string;
  accessToken: string;
  merchantId: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class CieloError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly corpo?: unknown,
  ) {
    super(message);
    this.name = 'CieloError';
  }
}

export interface CriarPedidoCielo {
  /** Nosso identificador (aparece como número do pedido). */
  numero: string;
  /** Texto curto que a equipe vê na maquininha. */
  referencia: string;
  descricaoItem: string;
  valorCentavos: number;
  payment_code?: string;
  installments?: number;
  terminal?: string | null;
}

export class CieloSmartClient {
  private readonly fetchImpl: typeof fetch;
  readonly sandbox: boolean;

  constructor(private readonly cfg: CieloSmartConfig) {
    this.fetchImpl = cfg.fetchImpl ?? fetch;
    this.sandbox = cfg.ambiente === 'sandbox';
  }

  private get base() {
    return CIELO_ORDER_MANAGER_URL[this.cfg.ambiente];
  }

  private async request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(`${this.base}${path}`, {
      method,
      headers: {
        'client-id': this.cfg.clientId,
        'access-token': this.cfg.accessToken,
        'merchant-id': this.cfg.merchantId,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 15_000),
    }).catch((err: unknown) => {
      throw new CieloError(`Não foi possível falar com a Cielo (${(err as Error).name === 'TimeoutError' ? 'tempo esgotado' : 'rede'})`);
    });
    const texto = await res.text();
    let corpo: unknown = null;
    try {
      corpo = texto ? JSON.parse(texto) : null;
    } catch {
      corpo = texto;
    }
    if (!res.ok) {
      const det = (corpo as { detail?: string; message?: string } | null)?.detail ?? (corpo as { message?: string } | null)?.message;
      throw new CieloError(det ? `Cielo respondeu ${res.status}: ${det}` : `Cielo respondeu HTTP ${res.status}`, res.status, corpo);
    }
    return corpo as T;
  }

  /** POST /orders — cria o pedido já como ENTERED (enviado para a maquininha). Devolve o id do pedido. */
  async criarPedido(p: CriarPedidoCielo): Promise<string> {
    const corpo = {
      number: p.numero,
      reference: p.referencia,
      status: 'ENTERED',
      items: [{ sku: p.numero, name: p.descricaoItem, unit_price: p.valorCentavos, quantity: 1, unit_of_measure: 'EACH' }],
      transactions: [],
      price: p.valorCentavos,
      remaining: p.valorCentavos,
      ...(p.payment_code ? { payment_code: p.payment_code } : {}),
      ...(p.installments !== undefined && p.payment_code ? { installments: p.installments } : {}),
      ...(p.terminal ? { terminal_number: p.terminal } : {}),
    };
    const r = await this.request<{ id?: string }>('POST', '/orders', corpo);
    if (!r?.id) throw new CieloError('A Cielo não devolveu o id do pedido', 201, r);
    return r.id;
  }

  /** GET /orders/{id} */
  consultarPedido(id: string): Promise<unknown> {
    return this.request<unknown>('GET', `/orders/${encodeURIComponent(id)}`);
  }

  /** DELETE /orders/{id} — tira o pedido da maquininha (só faz sentido antes de pago). */
  async excluirPedido(id: string): Promise<void> {
    await this.request<unknown>('DELETE', `/orders/${encodeURIComponent(id)}`);
  }

  /**
   * POST /orders/{id}/transactions — só no sandbox: simula o pagamento na maquininha
   * (https://docs.cielo.com.br/cielo-smart/reference/adicionar-uma-transacao).
   */
  async simularPagamento(id: string, t: { valorCentavos: number; produto: 'CREDITO' | 'DEBITO' | 'PIX'; parcelas: number }): Promise<void> {
    if (!this.sandbox) throw new CieloError('Simulação só existe no ambiente sandbox');
    const nsu = String(Date.now()).slice(-6);
    await this.request<unknown>('POST', `/orders/${encodeURIComponent(id)}/transactions`, {
      external_id: id,
      status: 'CONFIRMED',
      terminal_number: '12345678',
      authorization_code: nsu,
      number: nsu,
      amount: t.valorCentavos,
      transaction_type: 'PAYMENT',
      paymentFields: { primaryProductName: t.produto, secondaryProductName: t.parcelas > 1 ? 'PARCELADO LOJA' : 'A VISTA', numberOfQuotas: t.parcelas > 1 ? t.parcelas : 0 },
      ...(t.produto === 'PIX' ? {} : { card: { brand: 'VISA', mask: '******5487' } }),
    });
  }
}
