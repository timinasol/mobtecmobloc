import { describe, expect, it } from 'vitest';
import { isVinValido, mascararVin, normalizarVin, validarVin, vinCheckDigitValido, vinSchema } from '../src';

describe('validação de VIN (chassi)', () => {
  it('aceita VIN de 17 caracteres válidos', () => {
    expect(validarVin('9C2KC1670JR500001')).toEqual({ valido: true, vin: '9C2KC1670JR500001' });
  });

  it('normaliza minúsculas, espaços e hífens', () => {
    expect(normalizarVin(' 9c2kc-1670 jr500001 ')).toBe('9C2KC1670JR500001');
    expect(isVinValido('9c2kc1670jr500001')).toBe(true);
  });

  it('rejeita tamanho diferente de 17', () => {
    expect(validarVin('9C2KC1670JR50000')).toEqual({ valido: false, erro: 'TAMANHO_INVALIDO' });
    expect(validarVin('9C2KC1670JR5000011')).toEqual({ valido: false, erro: 'TAMANHO_INVALIDO' });
  });

  it.each(['I', 'O', 'Q'])('rejeita a letra proibida %s', (letra) => {
    expect(validarVin(`9C2KC1670JR50000${letra}`)).toEqual({ valido: false, erro: 'LETRA_PROIBIDA' });
  });

  it('rejeita caracteres especiais', () => {
    expect(validarVin('9C2KC1670JR50000*')).toEqual({ valido: false, erro: 'CARACTERE_INVALIDO' });
  });

  it('schema Zod normaliza e valida', () => {
    expect(vinSchema.parse('9c2kc1670jr500001')).toBe('9C2KC1670JR500001');
    expect(vinSchema.safeParse('ABC').success).toBe(false);
  });

  it('dígito verificador norte-americano é informativo', () => {
    expect(vinCheckDigitValido('1M8GDM9AXKP042788')).toBe(true);
    expect(vinCheckDigitValido('1M8GDM9A1KP042788')).toBe(false);
  });

  it('mascara o chassi para exibição', () => {
    expect(mascararVin('9C2KC1670JR500001')).toBe('•••••••••••500001');
  });
});
