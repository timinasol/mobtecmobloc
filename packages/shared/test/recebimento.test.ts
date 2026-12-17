import { describe, expect, it } from 'vitest';
import { baixaManualSchema, cobrarSchema, descreverParte, parteRecebimentoSchema, resumirRecebimento } from '../src';

describe('recebimento no balcão', () => {
  it('soma várias formas, calcula troco e resume como MULTIPLO', () => {
    const r = resumirRecebimento(30000, [
      { metodo: 'DINHEIRO', valorCentavos: 10000, valorRecebidoCentavos: 10500 },
      { metodo: 'CARTAO', valorCentavos: 20000, tipoCartao: 'CREDITO', parcelas: 3 },
    ]);
    expect(r).toEqual({ totalCentavos: 30000, trocoCentavos: 500, diferencaCentavos: 0, metodo: 'MULTIPLO' });
  });
  it('uma forma só mantém o método', () => {
    expect(resumirRecebimento(5000, [{ metodo: 'PIX', valorCentavos: 5000 }]).metodo).toBe('PIX');
  });
  it('cartão exige crédito/débito; débito não parcela; troco só no dinheiro', () => {
    expect(parteRecebimentoSchema.safeParse({ metodo: 'CARTAO', valorCentavos: 100 }).success).toBe(false);
    expect(parteRecebimentoSchema.safeParse({ metodo: 'CARTAO', valorCentavos: 100, tipoCartao: 'DEBITO', parcelas: 2 }).success).toBe(false);
    expect(parteRecebimentoSchema.safeParse({ metodo: 'PIX', valorCentavos: 100, valorRecebidoCentavos: 200 }).success).toBe(false);
    expect(parteRecebimentoSchema.safeParse({ metodo: 'DINHEIRO', valorCentavos: 100, valorRecebidoCentavos: 50 }).success).toBe(false);
    expect(parteRecebimentoSchema.safeParse({ metodo: 'CARTAO', valorCentavos: 100, tipoCartao: 'CREDITO', parcelas: 6 }).success).toBe(true);
  });
  it('boleto não é mais aceito', () => {
    expect(baixaManualSchema.safeParse({ metodo: 'BOLETO' }).success).toBe(false);
    expect(cobrarSchema.safeParse({ metodo: 'BOLETO' }).success).toBe(false);
  });
  it('descreve a forma em português', () => {
    expect(descreverParte({ metodo: 'CARTAO', tipoCartao: 'CREDITO', parcelas: 3, bandeira: 'Visa' })).toBe('Cartão de crédito 3x (Visa)');
    expect(descreverParte({ metodo: 'CARTAO', tipoCartao: 'DEBITO' })).toBe('Cartão de débito');
  });
});
