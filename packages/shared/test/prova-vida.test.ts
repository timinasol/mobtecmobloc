import { describe, expect, it } from 'vitest';
import { avancarDesafio, novoEstado, problemaRosto, provaVidaSchema, rostoFrontal, sortearDesafios, type LeituraRosto } from '../src';

const base: LeituraRosto = { rostos: 1, tamanho: 0.4, olhoEsquerdo: 0.95, olhoDireito: 0.95, sorriso: 0.05, yaw: 2 };
const rodar = (desafio: Parameters<typeof novoEstado>[0], quadros: LeituraRosto[]) => quadros.reduce(avancarDesafio, novoEstado(desafio));

describe('prova de vida — rosto', () => {
  it('exige exatamente um rosto grande o bastante', () => {
    expect(problemaRosto({ rostos: 0 })).toBe('NENHUM_ROSTO');
    expect(problemaRosto({ ...base, rostos: 2 })).toBe('MAIS_DE_UM_ROSTO');
    expect(problemaRosto({ ...base, tamanho: 0.1 })).toBe('APROXIME');
    expect(problemaRosto(base)).toBeNull();
  });
  it('frontal: de frente e de olhos abertos', () => {
    expect(rostoFrontal(base)).toBe(true);
    expect(rostoFrontal({ ...base, yaw: 30 })).toBe(false);
    expect(rostoFrontal({ ...base, olhoEsquerdo: 0.1 })).toBe(false);
  });
});

describe('prova de vida — desafios', () => {
  it('piscar exige olhos abertos e depois fechados', () => {
    expect(rodar('PISCAR', [base, { ...base, olhoEsquerdo: 0.1, olhoDireito: 0.1 }]).concluido).toBe(true);
  });
  it('foto parada com olhos fechados não conta como piscada', () => {
    const fechado = { ...base, olhoEsquerdo: 0.1, olhoDireito: 0.1 };
    expect(rodar('PISCAR', [fechado, fechado, fechado]).concluido).toBe(false);
  });
  it('foto parada de frente nunca conclui nenhum desafio', () => {
    for (const d of ['PISCAR', 'SORRIR', 'VIRAR_ROSTO'] as const) expect(rodar(d, [base, base, base, base]).concluido).toBe(false);
  });
  it('sorrir e virar o rosto (qualquer lado)', () => {
    expect(rodar('SORRIR', [base, { ...base, sorriso: 0.9 }]).concluido).toBe(true);
    expect(rodar('VIRAR_ROSTO', [base, { ...base, yaw: -28 }]).concluido).toBe(true);
    expect(rodar('VIRAR_ROSTO', [base, { ...base, yaw: 25 }]).concluido).toBe(true);
  });
  it('quadro com dois rostos é ignorado', () => {
    expect(rodar('SORRIR', [base, { ...base, rostos: 2, sorriso: 0.9 }]).concluido).toBe(false);
  });
  it('sorteia desafios distintos', () => {
    const d = sortearDesafios(2, () => 0.99);
    expect(d).toHaveLength(2);
    expect(new Set(d).size).toBe(2);
  });
});

describe('prova de vida — resumo enviado', () => {
  const ok = { versao: 'web-1', desafios: ['PISCAR', 'SORRIR'], quadrosAnalisados: 12, duracaoMs: 6000, concluidaEm: '2026-12-02T15:00:00.000Z' };
  it('aceita um resumo válido do webapp e os antigos do app', () => {
    expect(provaVidaSchema.safeParse(ok).success).toBe(true);
    expect(provaVidaSchema.safeParse({ ...ok, versao: 'mlkit-1' }).success).toBe(true);
    expect(provaVidaSchema.safeParse({ ...ok, versao: 'outra' }).success).toBe(false);
  });
  it('recusa poucos desafios, repetidos ou rápido demais', () => {
    expect(provaVidaSchema.safeParse({ ...ok, desafios: ['PISCAR'] }).success).toBe(false);
    expect(provaVidaSchema.safeParse({ ...ok, desafios: ['PISCAR', 'PISCAR'] }).success).toBe(false);
    expect(provaVidaSchema.safeParse({ ...ok, duracaoMs: 500 }).success).toBe(false);
  });
});
