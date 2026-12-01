import { randomUUID } from 'node:crypto';
import { PaymentGateway, PaymentGatewayError } from './payment.gateway';
import type { CartaoGateway, ClienteGateway, CobrancaCriada, CriarCobrancaInput, EstornoResultado, EventoPagamento } from './payment.types';
import { normalizarWebhookPagarme } from './pagarme.gateway';

/**
 * Gateway simulado. Cartão com token terminando em "0002" é recusado; os demais aprovam na hora.
 * PIX/boleto ficam PENDENTES até `simularPagamento` (ou o webhook simulado em dev).
 * Webhooks usam o mesmo formato da Pagar.me para os testes serem realistas.
 */
export class MockPaymentGateway extends PaymentGateway {
  readonly provider = 'mock';
  readonly cobrancas = new Map<string, CriarCobrancaInput & { chargeId: string; orderId: string; status: string }>();
  readonly webhookSecret = 'mock-webhook';

  async upsertCliente(cliente: ClienteGateway, id?: string | null): Promise<string> {
    return id ?? `cus_mock_${cliente.referencia.slice(-10)}`;
  }

  async criarCobranca(input: CriarCobrancaInput): Promise<CobrancaCriada> {
    const orderId = `or_mock_${randomUUID().slice(0, 12)}`;
    const chargeId = `ch_mock_${randomUUID().slice(0, 12)}`;
    if (input.metodo === 'CARTAO') {
      const recusado = (input.cardToken ?? input.gatewayCardId ?? '').endsWith('0002');
      this.cobrancas.set(chargeId, { ...input, chargeId, orderId, status: recusado ? 'failed' : 'paid' });
      return {
        gatewayOrderId: orderId,
        gatewayChargeId: chargeId,
        status: recusado ? 'FALHOU' : 'PAGO',
        cartao: { bandeira: 'visa', ultimos4: '1111', gatewayCardId: input.gatewayCardId ?? 'card_mock_1' },
        mensagem: recusado ? 'Transação não autorizada (mock)' : 'Transação capturada com sucesso (mock)',
        raw: { mock: true },
      };
    }
    this.cobrancas.set(chargeId, { ...input, chargeId, orderId, status: 'pending' });
    if (input.metodo === 'PIX') {
      const exp = new Date(Date.now() + (input.pixExpiraEmSegundos ?? 86_400) * 1000);
      return {
        gatewayOrderId: orderId,
        gatewayChargeId: chargeId,
        status: 'PENDENTE',
        pix: {
          qrCode: `00020126580014br.gov.bcb.pix0136mock-${chargeId}5204000053039865406${(input.valorCentavos / 100).toFixed(2)}5802BR6304ABCD`,
          qrCodeUrl: `https://mock.pagar.me/pix/${chargeId}.png`,
          expiraEm: exp,
        },
        raw: { mock: true },
      };
    }
    return {
      gatewayOrderId: orderId,
      gatewayChargeId: chargeId,
      status: 'PENDENTE',
      boleto: {
        url: `https://mock.pagar.me/boleto/${chargeId}`,
        linhaDigitavel: '34191.79001 01043.510047 91020.150008 1 00000000000000',
        pdf: `https://mock.pagar.me/boleto/${chargeId}.pdf`,
      },
      raw: { mock: true },
    };
  }

  async estornar(chargeId: string): Promise<EstornoResultado> {
    const c = this.cobrancas.get(chargeId);
    if (!c) throw new PaymentGatewayError('Cobrança não encontrada (mock)', 404);
    const status = c.status === 'paid' ? 'ESTORNADO' : 'CANCELADO';
    c.status = status === 'ESTORNADO' ? 'refunded' : 'canceled';
    return { sucesso: true, status, raw: { mock: true } };
  }

  async consultarCobranca(chargeId: string) {
    const c = this.cobrancas.get(chargeId);
    return {
      status: c?.status === 'paid' ? ('PAGO' as const) : ('PENDENTE' as const),
      valorPagoCentavos: c?.status === 'paid' ? c.valorCentavos : null,
      pagoEm: c?.status === 'paid' ? new Date() : null,
      raw: { mock: true },
    };
  }

  async salvarCartao(_customerId: string, cardToken: string): Promise<CartaoGateway> {
    return { gatewayCardId: `card_mock_${cardToken.slice(-6)}`, bandeira: 'visa', ultimos4: cardToken.slice(-4).padStart(4, '1'), validadeMes: 12, validadeAno: 2030 };
  }

  async removerCartao(): Promise<void> {}

  validarWebhook(headers: Record<string, string | string[] | undefined>): boolean {
    const auth = String(headers.authorization ?? '');
    return auth === `Basic ${Buffer.from(`mobloc:${this.webhookSecret}`).toString('base64')}`;
  }

  normalizarWebhook(body: unknown): EventoPagamento | null {
    return normalizarWebhookPagarme(body);
  }

  /** Monta o webhook `charge.paid` no formato Pagar.me para uma cobrança criada. */
  webhookPagamento(chargeId: string, tipo = 'charge.paid'): Record<string, unknown> {
    const c = this.cobrancas.get(chargeId);
    if (!c) throw new Error(`Cobrança ${chargeId} não existe no mock`);
    if (tipo === 'charge.paid') c.status = 'paid';
    return {
      id: `hook_${randomUUID().slice(0, 12)}`,
      type: tipo,
      created_at: new Date().toISOString(),
      data: {
        id: chargeId,
        code: c.referencia,
        status: tipo === 'charge.paid' ? 'paid' : tipo === 'charge.refunded' ? 'refunded' : 'failed',
        amount: c.valorCentavos,
        paid_amount: tipo === 'charge.paid' ? c.valorCentavos : 0,
        paid_at: tipo === 'charge.paid' ? new Date().toISOString() : undefined,
        order: { id: c.orderId, code: c.referencia },
        metadata: { pagamentoId: c.referencia },
      },
    };
  }

  authHeader(): string {
    return `Basic ${Buffer.from(`mobloc:${this.webhookSecret}`).toString('base64')}`;
  }
}
