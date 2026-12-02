import { describe, expect, it } from 'vitest';
import { isCnpjValido, isCpfOuCnpjValido, motoCreateSchema, motoUpdateSchema } from '../src';

const base = {
  nome: 'Moto 01',
  imeiRastreador: '860000000000001',
  cpfCnpjPagador: '529.982.247-25',
  chassi: 'LXYPCKL06R0000001',
};

describe('CPF/CNPJ do pagador', () => {
  it('aceita CPF e CNPJ válidos, com ou sem pontuação', () => {
    expect(isCnpjValido('11.222.333/0001-81')).toBe(true);
    expect(isCpfOuCnpjValido('11222333000181')).toBe(true);
    expect(isCpfOuCnpjValido('52998224725')).toBe(true);
  });

  it('recusa dígito verificador errado, sequência repetida e tamanho errado', () => {
    expect(isCnpjValido('11222333000182')).toBe(false);
    expect(isCnpjValido('11111111111111')).toBe(false);
    expect(isCpfOuCnpjValido('5299822472')).toBe(false);
    expect(isCpfOuCnpjValido('')).toBe(false);
  });
});

describe('cadastro de moto (campos do Traccar)', () => {
  it('exige Nome, Identificador, CPF/CNPJ e Chassi; Nº Nota e o resto são opcionais', () => {
    const r = motoCreateSchema.parse(base);
    expect(r.cpfCnpjPagador).toBe('52998224725');
    expect(r.numeroNota).toBeUndefined();
    expect(r.numeroMotor).toBeUndefined();

    for (const campo of ['nome', 'imeiRastreador', 'cpfCnpjPagador', 'chassi'] as const) {
      const { [campo]: _omitido, ...sem } = base;
      expect(motoCreateSchema.safeParse(sem).success, campo).toBe(false);
    }
  });

  it('aceita identificador que não é IMEI (número de série do Traccar)', () => {
    expect(motoCreateSchema.safeParse({ ...base, imeiRastreador: 'SN-ABC123' }).success).toBe(true);
    expect(motoCreateSchema.safeParse({ ...base, imeiRastreador: 'com espaço' }).success).toBe(false);
  });

  it('não deixa remover o identificador na edição', () => {
    expect(motoUpdateSchema.safeParse({ imeiRastreador: null }).success).toBe(false);
    expect(motoUpdateSchema.safeParse({ numeroMotor: null }).success).toBe(true);
  });
});
