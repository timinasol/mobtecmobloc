import { describe, expect, it } from 'vitest';
import { avaliarDevolucao, distanciaKm } from '../src/devolucao';

const agora = new Date('2026-12-14T15:00:00Z');
const ponto = { lat: -18.9186, lng: -48.2772 };
// ~0,009° de latitude ≈ 1 km
const aKm = (km: number) => ({ lat: ponto.lat + km * 0.009, lng: ponto.lng });
const pos = (km: number, extra: Partial<{ velocidadeKmh: number; ignicao: boolean; em: Date }> = {}) => ({ ...aKm(km), velocidadeKmh: 0, ignicao: false, em: agora, ...extra });
const base = { agora, fim: new Date(agora.getTime() + 20 * 60_000), raioMetros: 150, ponto };

describe('avaliarDevolucao', () => {
  it('distância aproximada', () => {
    expect(distanciaKm(ponto.lat, ponto.lng, aKm(1).lat, aKm(1).lng)).toBeCloseTo(1, 1);
  });
  it('dentro do raio conta como no ponto', () => {
    expect(avaliarDevolucao({ ...base, posicao: pos(0.1) })).toMatchObject({ situacao: 'NO_PONTO', etaMin: 0 });
  });
  it('aproximando = a caminho; afastando = prioridade 1', () => {
    expect(avaliarDevolucao({ ...base, posicao: pos(2, { velocidadeKmh: 30 }), anterior: aKm(3) })).toMatchObject({ situacao: 'A_CAMINHO', prioridade: 3 });
    expect(avaliarDevolucao({ ...base, posicao: pos(3, { velocidadeKmh: 30 }), anterior: aKm(2) })).toMatchObject({ situacao: 'SE_AFASTANDO', prioridade: 1 });
  });
  it('estima a chegada e avisa quando não dá tempo', () => {
    const longe = avaliarDevolucao({ ...base, posicao: pos(15, { velocidadeKmh: 30 }) });
    expect(longe.etaMin).toBe(47); // 15 km × 1,3 / 25 km/h
    expect(longe).toMatchObject({ deveAtrasar: true, prioridade: 2 });
    expect(avaliarDevolucao({ ...base, posicao: pos(2) })).toMatchObject({ situacao: 'PARADA', deveAtrasar: false });
  });
  it('vencida, sem sinal ou sem posição sobem de prioridade', () => {
    expect(avaliarDevolucao({ ...base, fim: new Date(agora.getTime() - 60_000), posicao: pos(2) })).toMatchObject({ prioridade: 1, minutosParaFim: -1 });
    expect(avaliarDevolucao({ ...base, posicao: pos(2, { em: new Date(agora.getTime() - 3_600_000) }) })).toMatchObject({ situacao: 'SEM_SINAL', prioridade: 1 });
    expect(avaliarDevolucao({ ...base, posicao: null })).toMatchObject({ situacao: 'SEM_POSICAO' });
    expect(avaliarDevolucao({ ...base, ponto: null, posicao: pos(1) })).toMatchObject({ situacao: 'SEM_PONTO' });
  });
});
