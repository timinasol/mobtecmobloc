import { describe, expect, it } from 'vitest';
import { crc16Pix, gerarPixCopiaECola, normalizarChavePix } from '../src/pix';

describe('PIX copia e cola', () => {
  it('CRC16 confere com o exemplo do manual do BR Code (Banco Central)', () => {
    const sem = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    expect(crc16Pix(sem)).toBe('1D3D');
  });

  it('reconhece a chave CNPJ da Mobtec e usa só os dígitos', () => {
    expect(normalizarChavePix('40.131.901/0001-37')).toEqual({ tipo: 'CNPJ', valor: '40131901000137' });
    expect(normalizarChavePix('financeiro@mobtec.com.br')?.tipo).toBe('EMAIL');
    expect(normalizarChavePix('(34) 99999-1234')).toEqual({ tipo: 'TELEFONE', valor: '+5534999991234' });
    expect(normalizarChavePix('123.456.789-09')).toEqual({ tipo: 'CPF', valor: '12345678909' });
    expect(normalizarChavePix('abc')).toBeNull();
  });

  it('monta o código com valor, recebedor, cidade e identificador', () => {
    const c = gerarPixCopiaECola({ chave: '40.131.901/0001-37', recebedor: 'Mobtec Locações', cidade: 'Araguari', valorCentavos: 25990, txid: 'MOBLOC-AB12cd' });
    expect(c.startsWith('000201')).toBe(true);
    expect(c).toContain('0014br.gov.bcb.pix011440131901000137');
    expect(c).toContain('5406259.90');
    expect(c).toContain('5915MOBTEC LOCACOES');
    expect(c).toContain('6008ARAGUARI');
    expect(c).toContain('62160512MOBLOCAB12cd');
    expect(c.slice(-4)).toBe(crc16Pix(c.slice(0, -4)));
  });

  it('recusa valor zerado e chave inválida', () => {
    expect(() => gerarPixCopiaECola({ chave: '40131901000137', recebedor: 'X', cidade: 'Y', valorCentavos: 0 })).toThrow();
    expect(() => gerarPixCopiaECola({ chave: 'x', recebedor: 'X', cidade: 'Y', valorCentavos: 100 })).toThrow();
  });
});
