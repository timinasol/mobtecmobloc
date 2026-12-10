import { describe, expect, it } from 'vitest';
import { avaliarSegurancaBloqueio, nosParaKmh, voltsParaPercentual } from '../src';

describe('trava de velocidade no bloqueio', () => {
  it('permite bloquear com ignição desligada mesmo com ruído de velocidade', () => {
    expect(avaliarSegurancaBloqueio({ ignition: false, speedKmh: 12 })).toEqual({ permitido: true });
  });

  it('permite bloquear abaixo de 5 km/h com ignição ligada', () => {
    expect(avaliarSegurancaBloqueio({ ignition: true, speedKmh: 4.9 })).toEqual({ permitido: true });
  });

  it('nega bloqueio a 5 km/h ou mais com ignição ligada', () => {
    expect(avaliarSegurancaBloqueio({ ignition: true, speedKmh: 5 })).toEqual({ permitido: false, motivo: 'EM_MOVIMENTO' });
    expect(avaliarSegurancaBloqueio({ ignition: null, speedKmh: 40 })).toEqual({ permitido: false, motivo: 'EM_MOVIMENTO' });
  });

  it('nega quando não há telemetria', () => {
    expect(avaliarSegurancaBloqueio(null)).toEqual({ permitido: false, motivo: 'TELEMETRIA_INDISPONIVEL' });
    expect(avaliarSegurancaBloqueio({ ignition: true, speedKmh: null })).toEqual({ permitido: false, motivo: 'TELEMETRIA_INDISPONIVEL' });
  });

  it('nega com o rastreador offline, mesmo que a última posição diga parada', () => {
    expect(avaliarSegurancaBloqueio({ ignition: false, speedKmh: 0, online: false })).toEqual({ permitido: false, motivo: 'TELEMETRIA_INDISPONIVEL' });
    expect(avaliarSegurancaBloqueio({ ignition: false, speedKmh: 0, online: true })).toEqual({ permitido: true });
  });

  it('respeita limite configurável', () => {
    expect(avaliarSegurancaBloqueio({ ignition: true, speedKmh: 8 }, 10)).toEqual({ permitido: true });
  });
});

describe('conversões de telemetria', () => {
  it('nós → km/h', () => {
    expect(nosParaKmh(10)).toBe(18.5);
    expect(nosParaKmh(0)).toBe(0);
  });

  it('volts → % pela curva da bateria', () => {
    expect(voltsParaPercentual(84)).toBe(100);
    expect(voltsParaPercentual(55)).toBe(0);
    expect(voltsParaPercentual(73)).toBe(50);
    expect(voltsParaPercentual(71.5)).toBe(40);
  });
});
