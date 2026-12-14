import { describe, expect, it } from 'vitest';
import {
  calcularDataFim,
  calcularFimPlano,
  diasDoPlanoPorHoras,
  duracaoPlanoMs,
  rotuloDuracaoPlano,
  duracaoCurta,
  statusAposAssinatura,
  calcularInicioRenovacao,
  calcularProgressoLocacao,
  rastreadorOnline,
} from '../src';

const inicio = new Date('2026-03-10T14:00:00.000Z');

describe('cálculo de vencimento', () => {
  it('diário vence 24 h depois, mantendo o horário', () => {
    expect(calcularDataFim(inicio, 1).toISOString()).toBe('2026-03-11T14:00:00.000Z');
  });

  it('mensal = 30 dias, atravessando a virada de mês', () => {
    expect(calcularDataFim(inicio, 30).toISOString()).toBe('2026-04-09T14:00:00.000Z');
  });

  it('rejeita duração inválida', () => {
    expect(() => calcularDataFim(inicio, 0)).toThrow(RangeError);
    expect(() => calcularDataFim(inicio, 1.5)).toThrow(RangeError);
  });

  it('renovação antes do vencimento começa no fim da anterior (sem perder dias)', () => {
    const fim = new Date('2026-03-17T14:00:00.000Z');
    expect(calcularInicioRenovacao(fim, new Date('2026-03-15T00:00:00Z')).toISOString()).toBe(fim.toISOString());
  });

  it('renovação após o vencimento começa agora', () => {
    const agora = new Date('2026-03-20T09:00:00.000Z');
    expect(calcularInicioRenovacao(new Date('2026-03-17T14:00:00Z'), agora).toISOString()).toBe(agora.toISOString());
  });

  it('progresso da locação para a barra de vida útil', () => {
    const fim = calcularDataFim(inicio, 10);
    const p = calcularProgressoLocacao(inicio, fim, new Date('2026-03-18T14:00:00Z'));
    expect(p).toMatchObject({ totalDias: 10, diasDecorridos: 8, diasRestantes: 2, percentualDecorrido: 80, vencendo: true, vencida: false });
    expect(calcularProgressoLocacao(inicio, fim, new Date('2026-04-01T00:00:00Z')).vencida).toBe(true);
  });

  it('rastreador online nas últimas X horas', () => {
    const agora = new Date('2026-03-10T14:00:00Z');
    expect(rastreadorOnline(new Date('2026-03-10T10:00:00Z'), 24, agora)).toBe(true);
    expect(rastreadorOnline(new Date('2026-03-08T10:00:00Z'), 24, agora)).toBe(false);
    expect(rastreadorOnline(null, 24, agora)).toBe(false);
  });
});

describe('duracaoCurta', () => {
  it('formata dias, horas e minutos', () => {
    expect(duracaoCurta(2 * 86_400_000 + 5 * 3_600_000 + 60_000)).toBe('2 d 5 h');
    expect(duracaoCurta(3 * 86_400_000)).toBe('3 d');
    expect(duracaoCurta(5 * 3_600_000 + 12 * 60_000)).toBe('5 h 12 min');
    expect(duracaoCurta(12 * 60_000 + 30_000)).toBe('12 min');
    expect(duracaoCurta(10_000)).toBe('menos de 1 min');
    expect(duracaoCurta(-5)).toBe('menos de 1 min');
  });
});

describe('statusAposAssinatura', () => {
  it('contrato vai para a vistoria; aditivo só vale pago', () => {
    expect(statusAposAssinatura('CONTRATO', 'PENDENTE')).toBe('PENDENTE_VISTORIA');
    expect(statusAposAssinatura('ADITIVO', 'PAGO')).toBe('ATIVA');
    expect(statusAposAssinatura('ADITIVO', 'PENDENTE')).toBe('PENDENTE_PAGAMENTO');
    expect(statusAposAssinatura('ADITIVO', 'ATRASADO')).toBe('PENDENTE_PAGAMENTO');
  });
});

describe('plano por horas', () => {
  it('horas valem mais que dias e contam a partir do início', () => {
    const inicio = new Date('2026-12-14T10:00:00Z');
    expect(calcularFimPlano(inicio, { duracaoDias: 1, duracaoHoras: 4 }).toISOString()).toBe('2026-12-14T14:00:00.000Z');
    expect(calcularFimPlano(inicio, { duracaoDias: 7, duracaoHoras: null }).toISOString()).toBe('2026-12-21T10:00:00.000Z');
    expect(duracaoPlanoMs({ duracaoDias: 2 })).toBe(2 * 86_400_000);
  });
  it('rótulos e dias equivalentes', () => {
    expect(rotuloDuracaoPlano({ duracaoDias: 1, duracaoHoras: 1 })).toBe('1 hora');
    expect(rotuloDuracaoPlano({ duracaoDias: 1, duracaoHoras: 12 })).toBe('12 horas');
    expect(rotuloDuracaoPlano({ duracaoDias: 1 })).toBe('1 dia');
    expect(rotuloDuracaoPlano({ duracaoDias: 30, duracaoHoras: null })).toBe('30 dias');
    expect(diasDoPlanoPorHoras(4)).toBe(1);
    expect(diasDoPlanoPorHoras(25)).toBe(2);
  });
});
