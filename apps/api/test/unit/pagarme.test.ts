import { describe, expect, it, vi } from 'vitest';
import { mapStatus, normalizarWebhookPagarme, PagarmeGateway } from '@/integrations/payment/pagarme.gateway';
import { PaymentGatewayError } from '@/integrations/payment';

function gateway(handler: (url: string, init: RequestInit) => { status: number; body: unknown }) {
  const calls: Array<{ url: string; init: RequestInit; body: unknown }> = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init: init ?? {}, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = handler(url, init ?? {});
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
  const gw = new PagarmeGateway({ baseUrl: 'https://api.pagar.me/core/v5', secretKey: 'sk_test_abc', webhookUser: 'mobloc', webhookPassword: 's3nha', timeoutMs: 1000, fetchImpl });
  return { gw, calls };
}

const cliente = { referencia: 'usr_1', nome: 'Maria', email: 'm@x.com', cpf: '529.982.247-25', telefone: '34991112222' };

describe('PagarmeGateway (API Core v5)', () => {
  it('autentica com Basic (secret key + senha vazia) e cria pedido PIX', async () => {
    const { gw, calls } = gateway(() => ({
      status: 200,
      body: { id: 'or_1', status: 'pending', charges: [{ id: 'ch_1', status: 'pending', payment_method: 'pix', last_transaction: { qr_code: '000201...', qr_code_url: 'https://qr', expires_at: '2026-12-02T12:00:00Z' } }] },
    }));
    const r = await gw.criarCobranca({ referencia: 'pag_1', valorCentavos: 24900, descricao: 'Locação', metodo: 'PIX', cliente, gatewayCustomerId: 'cus_1', vencimento: new Date(), pixExpiraEmSegundos: 3600 });
    expect(calls[0]!.url).toBe('https://api.pagar.me/core/v5/orders');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('sk_test_abc:').toString('base64')}`);
    expect(calls[0]!.body).toMatchObject({ code: 'pag_1', customer_id: 'cus_1', items: [{ amount: 24900, quantity: 1 }], payments: [{ payment_method: 'pix', pix: { expires_in: 3600 } }], metadata: { pagamentoId: 'pag_1' } });
    expect(r).toMatchObject({ gatewayOrderId: 'or_1', gatewayChargeId: 'ch_1', status: 'PENDENTE', pix: { qrCode: '000201...', qrCodeUrl: 'https://qr' } });
  });

  it('cartão com card_token e boleto com due_at', async () => {
    const { gw, calls } = gateway((url) => ({ status: 200, body: { id: 'or_2', charges: [{ id: 'ch_2', status: url.includes('orders') ? 'paid' : 'x', payment_method: 'credit_card', last_transaction: { card: { id: 'card_1', brand: 'Visa', last_four_digits: '1111' } } }] } }));
    const r = await gw.criarCobranca({ referencia: 'pag_2', valorCentavos: 100, descricao: 'x', metodo: 'CARTAO', cliente, cardToken: 'token_abc', vencimento: new Date(), parcelas: 2 });
    expect(calls[0]!.body).toMatchObject({ customer: { document: '52998224725', type: 'individual', phones: { mobile_phone: { area_code: '34', number: '991112222' } } }, payments: [{ payment_method: 'credit_card', credit_card: { card_token: 'token_abc', installments: 2 } }] });
    expect(r).toMatchObject({ status: 'PAGO', cartao: { ultimos4: '1111' } });
    const venc = new Date('2026-12-10T00:00:00Z');
    await gw.criarCobranca({ referencia: 'pag_3', valorCentavos: 100, descricao: 'x', metodo: 'BOLETO', cliente, vencimento: venc });
    expect(calls[1]!.body).toMatchObject({ payments: [{ payment_method: 'boleto', boleto: { due_at: venc.toISOString() } }] });
  });

  it('não repete POST de cobrança (evita cobrança dupla) e traduz erro da API', async () => {
    let n = 0;
    const { gw } = gateway(() => (n++, { status: 422, body: { message: 'The request is invalid.' } }));
    await expect(gw.criarCobranca({ referencia: 'p', valorCentavos: 1, descricao: 'x', metodo: 'PIX', cliente, vencimento: new Date() })).rejects.toThrow(PaymentGatewayError);
    expect(n).toBe(1);
  });

  it('estorno via DELETE /charges/{id}', async () => {
    const { gw, calls } = gateway(() => ({ status: 200, body: { id: 'ch_1', status: 'refunded' } }));
    expect(await gw.estornar('ch_1', 500)).toMatchObject({ sucesso: true, status: 'ESTORNADO' });
    expect(calls[0]).toMatchObject({ url: 'https://api.pagar.me/core/v5/charges/ch_1', init: { method: 'DELETE' }, body: { amount: 500 } });
  });

  it('valida Basic Auth do webhook', () => {
    const { gw } = gateway(() => ({ status: 200, body: {} }));
    expect(gw.validarWebhook({ authorization: `Basic ${Buffer.from('mobloc:s3nha').toString('base64')}` })).toBe(true);
    expect(gw.validarWebhook({ authorization: `Basic ${Buffer.from('mobloc:errada').toString('base64')}` })).toBe(false);
    expect(gw.validarWebhook({})).toBe(false);
  });

  it('normaliza webhooks charge.* e order.*', () => {
    expect(normalizarWebhookPagarme({ id: 'hook_1', type: 'charge.paid', data: { id: 'ch_1', status: 'paid', paid_amount: 24900, paid_at: '2026-12-01T10:00:00Z', order: { id: 'or_1', code: 'pag_1' }, metadata: { pagamentoId: 'pag_1' } } })).toMatchObject({
      eventId: 'hook_1',
      gatewayChargeId: 'ch_1',
      gatewayOrderId: 'or_1',
      status: 'PAGO',
      valorPagoCentavos: 24900,
      referencia: 'pag_1',
    });
    expect(normalizarWebhookPagarme({ id: 'h2', type: 'order.paid', data: { id: 'or_9', code: 'pag_9', charges: [{ id: 'ch_9', status: 'paid' }] } })).toMatchObject({ gatewayOrderId: 'or_9', gatewayChargeId: 'ch_9', referencia: 'pag_9' });
    expect(normalizarWebhookPagarme({ id: 'h3', type: 'recipient.created', data: {} })).toBeNull();
    expect(mapStatus('chargedback')).toBe('ESTORNADO');
    expect(mapStatus('not_authorized')).toBe('FALHOU');
  });
});
