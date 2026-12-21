import { describe, expect, it } from 'vitest';
import { codigoPagamentoCielo, cobrarMaquininhaSchema, lerPedidoCielo, lerTerminaisMaquininha, parteDaMaquininha, rotuloFormaMaquininha, validarTerminaisMaquininha } from '../src';

describe('maquininha Cielo', () => {
  it('lê os terminais "Nome=número" separados por ; , ou linha', () => {
    expect(lerTerminaisMaquininha('Balcão=1234567-8; Loja 2 = 7654321-0\n99999999')).toEqual([
      { nome: 'Balcão', numero: '1234567-8' },
      { nome: 'Loja 2', numero: '7654321-0' },
      { nome: '99999999', numero: '99999999' },
    ]);
    expect(lerTerminaisMaquininha('')).toEqual([]);
    expect(validarTerminaisMaquininha('Balcão=abc')).toBeTruthy();
    expect(validarTerminaisMaquininha('Balcão=1234567-8')).toBeFalsy();
  });

  it('traduz forma e parcelas no payment_code da Cielo', () => {
    expect(codigoPagamentoCielo('PIX', 1, 'loja')).toEqual({ payment_code: 'PIX', installments: 0 });
    expect(codigoPagamentoCielo('DEBITO', 1, 'loja')).toEqual({ payment_code: 'DEBITO_AVISTA', installments: 0 });
    expect(codigoPagamentoCielo('CREDITO', 1, 'loja')).toEqual({ payment_code: 'CREDITO_AVISTA', installments: 0 });
    expect(codigoPagamentoCielo('CREDITO', 3, 'loja')).toEqual({ payment_code: 'CREDITO_PARCELADO_LOJA', installments: 3 });
    expect(codigoPagamentoCielo('CREDITO', 3, 'adm')).toEqual({ payment_code: 'CREDITO_PARCELADO_ADM', installments: 3 });
    expect(codigoPagamentoCielo(null, 1, 'loja')).toEqual({});
  });

  it('parcelas só no crédito', () => {
    expect(cobrarMaquininhaSchema.safeParse({ pagamentoId: 'p', valorCentavos: 100, forma: 'DEBITO', parcelas: 2 }).success).toBe(false);
    expect(cobrarMaquininhaSchema.safeParse({ pagamentoId: 'p', valorCentavos: 100, forma: 'CREDITO', parcelas: 2 }).success).toBe(true);
  });

  it('lê o pedido em snake_case ou camelCase, descontando cancelamentos', () => {
    const r = lerPedidoCielo({
      status: 'PAID',
      transactions: [
        { status: 'CONFIRMED', transaction_type: 'PAYMENT', amount: 5000, number: '111', authorization_code: 'AAA', terminal_number: '1234567-8', card: { brand: 'MASTERCARD', mask: '******4321' }, payment_fields: { primary_product_name: 'CREDITO', number_of_quotas: '2' } },
        { status: 'CANCELLED', transaction_type: 'PAYMENT', amount: 999 },
      ],
    });
    expect(r).toMatchObject({ valorPagoCentavos: 5000, forma: 'CREDITO', parcelas: 2, bandeira: 'Mastercard', cartaoFinal: '4321', nsu: '111', autorizacao: 'AAA', terminal: '1234567-8' });
    const pix = lerPedidoCielo({ transactions: [{ status: 'CONFIRMED', transactionType: 'PAYMENT', amount: 300, paymentFields: { primaryProductName: 'PIX' } }, { status: 'CONFIRMED', transactionType: 'CANCELLATION', amount: 300 }] });
    expect(pix).toMatchObject({ valorPagoCentavos: 0, forma: 'PIX' });
    expect(lerPedidoCielo(null).valorPagoCentavos).toBe(0);
  });

  it('vira parte do recebimento no balcão', () => {
    expect(parteDaMaquininha({ valorCentavos: 1000, formaPaga: 'CREDITO', parcelasPagas: 3, bandeira: 'Visa', nsu: '1', autorizacao: '2' }))
      .toEqual({ metodo: 'CARTAO', valorCentavos: 1000, tipoCartao: 'CREDITO', parcelas: 3, bandeira: 'Visa', autorizacao: 'NSU 1 · Aut 2' });
    expect(parteDaMaquininha({ valorCentavos: 1000, formaPaga: 'PIX' })).toEqual({ metodo: 'PIX', valorCentavos: 1000 });
    expect(rotuloFormaMaquininha('CREDITO', 3)).toBe('Crédito 3x');
    expect(rotuloFormaMaquininha(null)).toBe('Cliente escolhe na maquininha');
  });
});
