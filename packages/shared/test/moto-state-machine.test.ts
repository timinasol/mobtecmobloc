import { describe, expect, it } from 'vitest';
import {
  assertTransicaoMoto,
  podeTransicionarMoto,
  StatusMoto,
  TRANSICOES_MOTO,
  TransicaoInvalidaError,
} from '../src';

describe('máquina de estados da moto', () => {
  it('fluxo feliz de locação: DISPONIVEL → RESERVADA → LOCADA → DISPONIVEL', () => {
    expect(podeTransicionarMoto('DISPONIVEL', 'RESERVADA')).toBe(true);
    expect(podeTransicionarMoto('RESERVADA', 'LOCADA')).toBe(true);
    expect(podeTransicionarMoto('LOCADA', 'DISPONIVEL')).toBe(true);
  });

  it('não permite MANUTENCAO → LOCADA direto', () => {
    expect(podeTransicionarMoto('MANUTENCAO', 'LOCADA')).toBe(false);
    expect(() => assertTransicaoMoto('MANUTENCAO', 'LOCADA')).toThrow(TransicaoInvalidaError);
  });

  it('não permite transição para o mesmo status', () => {
    for (const s of Object.values(StatusMoto)) expect(podeTransicionarMoto(s, s)).toBe(false);
  });

  it('bloqueio por inadimplência e desbloqueio: LOCADA ↔ BLOQUEADA', () => {
    expect(podeTransicionarMoto('LOCADA', 'BLOQUEADA')).toBe(true);
    expect(podeTransicionarMoto('BLOQUEADA', 'LOCADA')).toBe(true);
  });

  it('moto sinistrada não volta a ser locada sem passar por manutenção', () => {
    expect(podeTransicionarMoto('SINISTRADA', 'LOCADA')).toBe(false);
    expect(podeTransicionarMoto('SINISTRADA', 'DISPONIVEL')).toBe(false);
    expect(podeTransicionarMoto('SINISTRADA', 'MANUTENCAO')).toBe(true);
  });

  it('todo status tem regras definidas e só aponta para status válidos', () => {
    const todos = Object.values(StatusMoto);
    for (const s of todos) {
      expect(TRANSICOES_MOTO[s]).toBeDefined();
      for (const destino of TRANSICOES_MOTO[s]) expect(todos).toContain(destino);
    }
  });
});
