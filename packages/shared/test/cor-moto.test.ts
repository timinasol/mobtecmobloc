import { describe, expect, it } from 'vitest';
import { COR_MOTO_PADRAO, corClara, hexDaCor } from '../src/cor-moto';

describe('hexDaCor', () => {
  it('reconhece gênero, acento, inglês e cor composta', () => {
    expect(hexDaCor('Preta')).toBe(hexDaCor('preto'));
    expect(hexDaCor('Vermelho Ferrari')).toBe(hexDaCor('Vermelha'));
    expect(hexDaCor('AMARELO')).toBe('#FCC917');
    expect(hexDaCor('Azul Royal')).toBe('#2E66A5');
    expect(hexDaCor('lilás')).toBe(hexDaCor('Roxa'));
    expect(hexDaCor('#00ff00')).toBe('#00FF00');
  });
  it('cai no azul da marca quando não conhece a cor', () => {
    expect(hexDaCor('Furta-cor')).toBe(COR_MOTO_PADRAO);
    expect(hexDaCor('')).toBe(COR_MOTO_PADRAO);
    expect(hexDaCor(null)).toBe(COR_MOTO_PADRAO);
  });
  it('marca cores claras', () => {
    expect(corClara(hexDaCor('Branca'))).toBe(true);
    expect(corClara(hexDaCor('Preta'))).toBe(false);
  });
});

describe('rotuloMotoCliente', () => {
  it('mostra só a cor (no masculino) e a marca', async () => {
    const { rotuloMotoCliente } = await import('../src/cor-moto');
    expect(rotuloMotoCliente('Preta')).toBe('Veículo Preto - Mobloc');
    expect(rotuloMotoCliente('Azul Royal')).toBe('Veículo Azul Royal - Mobloc');
    expect(rotuloMotoCliente('vermelha')).toBe('Veículo Vermelho - Mobloc');
    expect(rotuloMotoCliente(null)).toBe('Veículo Mobloc');
  });
});
