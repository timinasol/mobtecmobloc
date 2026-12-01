import { describe, expect, it } from 'vitest';
import { compararVistorias, etapaCobranca, isCpfValido, renderizarTemplate, validarVistoria, CHECKLIST_PADRAO, FOTOS_OBRIGATORIAS } from '../src';

const H = 3_600_000;
const venc = new Date('2026-12-10T12:00:00Z');
const regua = { lembretesDiasAntes: [2, 0], toleranciaHoras: 24, bloqueioAutomatico: true };

describe('régua de cobrança', () => {
  it('lembretes D-2 e D0', () => {
    expect(etapaCobranca(venc, new Date(venc.getTime() - 50 * H), regua)).toEqual({ etapa: 'LEMBRETE', diasAntes: 2 });
    expect(etapaCobranca(venc, new Date(venc.getTime() - 30 * H), regua)).toEqual({ etapa: 'NADA' });
    expect(etapaCobranca(venc, new Date(venc.getTime() - 5 * H), regua)).toEqual({ etapa: 'LEMBRETE', diasAntes: 0 });
  });
  it('atraso dentro da tolerância e bloqueio após', () => {
    expect(etapaCobranca(venc, new Date(venc.getTime() + 2 * H), regua)).toMatchObject({ etapa: 'ATRASADO' });
    expect(etapaCobranca(venc, new Date(venc.getTime() + 24 * H), regua)).toMatchObject({ etapa: 'BLOQUEAR' });
    expect(etapaCobranca(venc, new Date(venc.getTime() + 99 * H), { ...regua, bloqueioAutomatico: false })).toMatchObject({ etapa: 'ATRASADO' });
  });
});

describe('CPF', () => {
  it('valida dígitos', () => {
    expect(isCpfValido('529.982.247-25')).toBe(true);
    expect(isCpfValido('529.982.247-24')).toBe(false);
    expect(isCpfValido('111.111.111-11')).toBe(false);
  });
});

describe('vistoria por chassi', () => {
  const checklist = CHECKLIST_PADRAO.map((item) => ({ item, ok: true }));
  it('exige chassi igual, fotos obrigatórias (inclui chassi gravado) e checklist completo', () => {
    expect(validarVistoria({ chassiMoto: 'LXYPCKL06R0000001', chassiConferido: 'lxypckl06r0000001', posicoesFotos: [...FOTOS_OBRIGATORIAS], checklist })).toEqual([]);
    const p = validarVistoria({ chassiMoto: 'LXYPCKL06R0000001', chassiConferido: 'LXYPCKL06R0000009', posicoesFotos: ['FRENTE'], checklist: checklist.slice(1) });
    expect(p.map((x) => x.codigo)).toEqual(expect.arrayContaining(['CHASSI_DIVERGENTE', 'FOTO_OBRIGATORIA_AUSENTE', 'ITEM_CHECKLIST_AUSENTE']));
    expect(p.some((x) => x.detalhe === 'CHASSI')).toBe(true);
  });
  it('compara entrega × devolução', () => {
    const dev = checklist.map((c) => (c.item === 'PNEUS' ? { item: 'PNEUS', ok: false, observacao: 'Furado' } : c));
    expect(compararVistorias(checklist, dev)).toEqual([{ item: 'PNEUS', observacaoEntrega: null, observacaoDevolucao: 'Furado' }]);
    // Item que já estava com problema na entrega não vira avaria.
    expect(compararVistorias(dev, dev)).toEqual([]);
  });
});

describe('template de contrato', () => {
  it('renderiza variáveis aninhadas e falha com lacunas', () => {
    expect(renderizarTemplate('Chassi {{ moto.chassi }} para {{cliente.nome}}', { moto: { chassi: 'ABC' }, cliente: { nome: 'Ana' } })).toBe('Chassi ABC para Ana');
    expect(() => renderizarTemplate('{{moto.cor}}', { moto: {} })).toThrow(/moto.cor/);
  });
});
