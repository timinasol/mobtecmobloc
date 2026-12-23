/**
 * Link de Pagamento Cielo — cartão de crédito e débito no app do cliente, na tela segura da Cielo.
 * Referência: https://docs.cielo.com.br/link/reference/lista-de-recursos
 *
 * - Base: `https://cieloecommerce.cielo.com.br/api/public` (mesma URL para produção; o ClientId/ClientSecret
 *   gerado no site Cielo é que define a loja).
 * - Token: `POST /v2/token` com Basic base64(ClientId:ClientSecret), corpo `grant_type=client_credentials`;
 *   vale 20 minutos.
 * - Link: `POST /v1/products/` com `type`, `name`, `price` (centavos), `OrderNumber`, `expirationDate`,
 *   `maxNumberOfInstallments`, `shipping.type = WithoutShipping` e os meios em
 *   `customLinkConfiguration.paymentTypes` (`CreditCard`, `DebitCard`). Resposta: `id` e `shortUrl`.
 * - Situação: `GET /v1/products/{id}/payments` → `orders[].payment.status` em texto (`Paid`, `Denied`,
 *   `Authorized`, `Pending`, `Expired`, `Voided`, `NotFinalized`).
 * - Excluir link: `DELETE /v1/products/{id}`.
 * - Débito: a autenticação do portador (3DS) acontece na própria tela da Cielo; nenhum dado de cartão
 *   passa pela Mobloc.
 */
export const CIELO_LINK_URL = 'https://cieloecommerce.cielo.com.br/api/public';

export interface CieloLinkConfig {
  clientId: string;
  clientSecret: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class CieloLinkError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly corpo?: unknown,
  ) {
    super(message);
    this.name = 'CieloLinkError';
  }
}

export type MeioCieloLink = 'CreditCard' | 'DebitCard';

export interface CriarLinkInput {
  /** Número do pedido (até 20 letras/números, sem repetir em 24 h). */
  numeroPedido: string;
  nome: string;
  descricao?: string;
  valorCentavos: number;
  expiraEm: Date;
  parcelasMax: number;
  meios: MeioCieloLink[];
  /** Texto na fatura do cartão (até 13). */
  descritorFatura?: string;
}

export interface LinkCriado {
  id: string;
  url: string;
  raw: unknown;
}

/** Situação consolidada do link: o pagamento aprovado vale mais que tentativas negadas. */
export type SituacaoLinkCielo = 'PAGO' | 'NEGADO' | 'AGUARDANDO';

export interface PagamentosDoLink {
  situacao: SituacaoLinkCielo;
  valorPagoCentavos: number | null;
  parcelas: number | null;
  pedido: string | null;
  raw: unknown;
}

interface PedidoLink {
  orderNumber?: string;
  payment?: { price?: number; numberOfPayments?: number; status?: string };
}

/** Data/hora de Brasília no formato do Link de Pagamento: `AAAA-MM-DD HH:mm:ss`. */
export function dataCieloLink(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  ) as Record<string, string>;
  return `${p.year}-${p.month}-${p.day} ${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second}`;
}

export function situacaoDosPedidos(pedidos: PedidoLink[]): Omit<PagamentosDoLink, 'raw'> {
  const pago = pedidos.find((o) => o.payment?.status === 'Paid');
  if (pago) return { situacao: 'PAGO', valorPagoCentavos: pago.payment?.price ?? null, parcelas: pago.payment?.numberOfPayments ?? null, pedido: pago.orderNumber ?? null };
  const ultimo = pedidos[pedidos.length - 1];
  const negado = !!ultimo && (ultimo.payment?.status === 'Denied' || ultimo.payment?.status === 'NotFinalized');
  return { situacao: negado ? 'NEGADO' : 'AGUARDANDO', valorPagoCentavos: null, parcelas: null, pedido: ultimo?.orderNumber ?? null };
}

export class CieloLinkClient {
  private readonly fetchImpl: typeof fetch;
  private token: { valor: string; expiraEm: number } | null = null;

  constructor(private readonly cfg: CieloLinkConfig) {
    this.fetchImpl = cfg.fetchImpl ?? fetch;
  }

  private get base() {
    return (this.cfg.baseUrl ?? CIELO_LINK_URL).replace(/\/$/, '');
  }

  private async chamar(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(url, { ...init, signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 15_000) });
    } catch (err) {
      throw new CieloLinkError(`Falha de comunicação com a Cielo: ${(err as Error).message}`);
    }
  }

  async obterToken(): Promise<string> {
    if (this.token && this.token.expiraEm > Date.now() + 30_000) return this.token.valor;
    const basic = Buffer.from(`${this.cfg.clientId}:${this.cfg.clientSecret}`).toString('base64');
    const res = await this.chamar(`${this.base}/v2/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
    });
    const corpo = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!res.ok || !corpo?.access_token) throw new CieloLinkError(`A Cielo recusou as credenciais do Link de Pagamento (HTTP ${res.status})`, res.status, corpo);
    this.token = { valor: corpo.access_token, expiraEm: Date.now() + (corpo.expires_in ?? 1200) * 1000 };
    return this.token.valor;
  }

  private async api<T>(metodo: 'GET' | 'POST' | 'DELETE', caminho: string, corpo?: unknown): Promise<T> {
    const token = await this.obterToken();
    const res = await this.chamar(`${this.base}${caminho}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const texto = await res.text();
    const json = texto ? (JSON.parse(texto) as unknown) : null;
    if (!res.ok) throw new CieloLinkError(`A Cielo respondeu HTTP ${res.status} no Link de Pagamento`, res.status, json);
    return json as T;
  }

  async criarLink(input: CriarLinkInput): Promise<LinkCriado> {
    const r = await this.api<{ id?: string; shortUrl?: string }>('POST', '/v1/products/', {
      OrderNumber: input.numeroPedido.replace(/[^A-Za-z0-9]/g, '').slice(0, 20),
      type: 'Service',
      name: input.nome.slice(0, 128),
      ...(input.descricao ? { description: input.descricao.slice(0, 256), showDescription: true } : {}),
      price: input.valorCentavos,
      expirationDate: dataCieloLink(input.expiraEm),
      maxNumberOfInstallments: Math.min(Math.max(input.parcelasMax, 1), 12),
      quantity: '1',
      softDescriptor: (input.descritorFatura ?? 'MOBLOC').replace(/[^A-Za-z0-9 ]/g, '').slice(0, 13),
      shipping: { type: 'WithoutShipping' },
      customLinkConfiguration: { paymentTypes: input.meios.map((type) => ({ type })) },
    });
    if (!r.id || !r.shortUrl) throw new CieloLinkError('A Cielo não devolveu o link de pagamento', undefined, r);
    return { id: r.id, url: r.shortUrl, raw: r };
  }

  async consultarPagamentos(linkId: string): Promise<PagamentosDoLink> {
    try {
      const r = await this.api<{ orders?: PedidoLink[] }>('GET', `/v1/products/${encodeURIComponent(linkId)}/payments`);
      return { ...situacaoDosPedidos(r?.orders ?? []), raw: r };
    } catch (err) {
      // Sem nenhuma tentativa de pagamento ainda a consulta pode responder 404: segue aguardando.
      if (err instanceof CieloLinkError && err.status === 404) return { situacao: 'AGUARDANDO', valorPagoCentavos: null, parcelas: null, pedido: null, raw: null };
      throw err;
    }
  }

  async excluirLink(linkId: string): Promise<void> {
    try {
      await this.api('DELETE', `/v1/products/${encodeURIComponent(linkId)}`);
    } catch (err) {
      if (err instanceof CieloLinkError && err.status === 404) return;
      throw err;
    }
  }
}
