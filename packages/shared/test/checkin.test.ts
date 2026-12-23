import { describe, expect, it } from 'vitest';
import { contagemRegressiva, lerQrCheckin, percentualRestante, textoQrCheckin } from '../src';

const TOKEN = 'aB3dE5fG7hJ9kL1mN3pQ5r';

describe('QR do check-in', () => {
  it('grava o link do webapp no QR', () => {
    expect(textoQrCheckin(TOKEN, 'https://painelmobloc.mobtec.com.br/')).toBe(`https://painelmobloc.mobtec.com.br/app/checkin/${TOKEN}`);
  });
  it('lê o link do webapp, o link antigo do app e o token puro', () => {
    expect(lerQrCheckin(textoQrCheckin(TOKEN, 'https://painelmobloc.mobtec.com.br'))).toBe(TOKEN);
    expect(lerQrCheckin(`mobloc://checkin/${TOKEN}`)).toBe(TOKEN);
    expect(lerQrCheckin(`https://painelmobloc.mobtec.com.br/checkin/${TOKEN}`)).toBe(TOKEN);
    expect(lerQrCheckin(`  ${TOKEN}\n`)).toBe(TOKEN);
  });
  it('recusa QR que não é de check-in', () => {
    expect(lerQrCheckin('https://exemplo.com')).toBeNull();
    expect(lerQrCheckin('mobloc://checkin/curto')).toBeNull();
    expect(lerQrCheckin('LXYPCKL06R0000001')).toBeNull();
    expect(lerQrCheckin(`mobloc://checkin/${TOKEN}/../x`)).toBeNull();
  });
});

describe('barra regressiva', () => {
  it('formata a contagem', () => {
    expect(contagemRegressiva(0)).toBe('00:00');
    expect(contagemRegressiva(-5000)).toBe('00:00');
    expect(contagemRegressiva(65_000)).toBe('01:05');
    expect(contagemRegressiva(3_600_000 + 61_000)).toBe('01:01:01');
    expect(contagemRegressiva(2 * 86_400_000 + 5 * 3_600_000 + 12 * 60_000 + 8_000)).toBe('2d 05:12:08');
  });
  it('percentual que resta diminui com o tempo', () => {
    expect(percentualRestante(0, 1000, 0)).toBe(100);
    expect(percentualRestante(0, 1000, 250)).toBe(75);
    expect(percentualRestante(0, 1000, 2000)).toBe(0);
    expect(percentualRestante(0, 1000, -10)).toBe(100);
    expect(percentualRestante(0, 3, 1)).toBe(66.7);
  });
});
