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

const MS_HORA = 60 * 60 * 1000;

/** Duração de um plano: `duracaoHoras` (planos por hora) vale mais que `duracaoDias`. */
export interface DuracaoPlano {
  duracaoDias: number;
  duracaoHoras?: number | null;
}

export function duracaoPlanoMs(p: DuracaoPlano): number {
  if (p.duracaoHoras && p.duracaoHoras > 0) return p.duracaoHoras * MS_HORA;
  if (!Number.isInteger(p.duracaoDias) || p.duracaoDias <= 0) throw new RangeError('duracaoDias deve ser um inteiro positivo');
  return p.duracaoDias * MS_DIA;
}

/** Fim de um período do plano a partir de `inicio` (locação, renovação ou check-in). */
export function calcularFimPlano(inicio: Date, p: DuracaoPlano): Date {
  return new Date(inicio.getTime() + duracaoPlanoMs(p));
}

/** "4 horas", "1 dia", "7 dias" — para telas, contrato e site. */
export function rotuloDuracaoPlano(p: DuracaoPlano): string {
  if (p.duracaoHoras && p.duracaoHoras > 0) return `${p.duracaoHoras} ${p.duracaoHoras === 1 ? 'hora' : 'horas'}`;
  return `${p.duracaoDias} ${p.duracaoDias === 1 ? 'dia' : 'dias'}`;
}

/** Dias equivalentes (arredondados para cima, mínimo 1) — mantém `duracaoDias` coerente num plano por horas. */
export const diasDoPlanoPorHoras = (horas: number) => Math.max(1, Math.ceil(horas / 24));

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

/**
 * Status da locação depois da assinatura. Contrato inicial vai para a vistoria de entrega
 * (que exige o pagamento inicial pago). Aditivo de renovação só vale com o pagamento confirmado.
 */
export function statusAposAssinatura(tipo: 'CONTRATO' | 'ADITIVO', statusPagamento: string): 'PENDENTE_VISTORIA' | 'ATIVA' | 'PENDENTE_PAGAMENTO' {
  if (tipo === 'CONTRATO') return 'PENDENTE_VISTORIA';
  return statusPagamento === 'PAGO' ? 'ATIVA' : 'PENDENTE_PAGAMENTO';
}

/** Início do motivo dos bloqueios automáticos por fim do período (usado para desfazer só esses). */
export const MOTIVO_BLOQUEIO_VENCIMENTO = 'Locação vencida';

/** Hora local (Brasília) para mensagens ao cliente: "18:40". */
export function horaBrasilia(d: Date): string {
  return d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
}
