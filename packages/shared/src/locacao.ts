import type { TipoPlano } from './enums';

const MS_DIA = 24 * 60 * 60 * 1000;

/** Duração padrão (dias) por tipo de plano. PERSONALIZADO usa `duracaoDias` do plano. */
export const DURACAO_PADRAO_DIAS: Record<Exclude<TipoPlano, 'PERSONALIZADO'>, number> = {
  DIARIO: 1,
  SEMANAL: 7,
  QUINZENAL: 15,
  MENSAL: 30,
};

/**
 * Calcula a data de fim (vencimento) de uma locação.
 * A duração é contada em blocos de 24 h a partir de `dataInicio` (UTC), sem
 * truncar o horário: uma locação diária iniciada às 14h vence às 14h do dia seguinte.
 */
export function calcularDataFim(dataInicio: Date, duracaoDias: number): Date {
  if (!Number.isInteger(duracaoDias) || duracaoDias <= 0) {
    throw new RangeError('duracaoDias deve ser um inteiro positivo');
  }
  return new Date(dataInicio.getTime() + duracaoDias * MS_DIA);
}

/**
 * Data de início de uma renovação: se a locação de origem ainda não venceu, a nova
 * começa no vencimento dela (sem perder dias); se já venceu, começa `agora`.
 */
export function calcularInicioRenovacao(dataFimOrigem: Date, agora: Date = new Date()): Date {
  return dataFimOrigem.getTime() > agora.getTime() ? new Date(dataFimOrigem) : new Date(agora);
}

export interface ProgressoLocacao {
  totalDias: number;
  diasDecorridos: number;
  diasRestantes: number;
  percentualDecorrido: number; // 0–100
  vencida: boolean;
  vencendo: boolean; // faltam <= 3 dias
}

/** Base da barra de "vida útil" da locação no app do cliente. */
export function calcularProgressoLocacao(
  dataInicio: Date,
  dataFim: Date,
  agora: Date = new Date(),
): ProgressoLocacao {
  const total = Math.max(1, dataFim.getTime() - dataInicio.getTime());
  const decorrido = Math.min(Math.max(0, agora.getTime() - dataInicio.getTime()), total);
  const restanteMs = Math.max(0, dataFim.getTime() - agora.getTime());
  return {
    totalDias: Math.round(total / MS_DIA),
    diasDecorridos: Math.floor(decorrido / MS_DIA),
    diasRestantes: Math.ceil(restanteMs / MS_DIA),
    percentualDecorrido: Math.round((decorrido / total) * 1000) / 10,
    vencida: agora.getTime() >= dataFim.getTime(),
    vencendo: restanteMs > 0 && restanteMs <= 3 * MS_DIA,
  };
}

/** O rastreador está "online" se comunicou nas últimas `horas` horas. */
export function rastreadorOnline(
  ultimaComunicacaoEm: Date | null | undefined,
  horas: number,
  agora: Date = new Date(),
): boolean {
  if (!ultimaComunicacaoEm) return false;
  return agora.getTime() - ultimaComunicacaoEm.getTime() <= horas * 60 * 60 * 1000;
}

/** Duração legível para a contagem da locação no app: "2 d 5 h", "5 h 12 min", "12 min", "menos de 1 min". */
export function duracaoCurta(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return h > 0 ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  return m > 0 ? `${m} min` : 'menos de 1 min';
}
