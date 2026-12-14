/**
 * Rastreio inteligente de devolução: a partir da posição atual (e de uma posição de alguns
 * minutos antes) diz se a moto já está no ponto, se está indo para ele ou se afastando,
 * estima a chegada e avisa quando a devolução deve atrasar.
 */

/** Distância em linha reta (km). */
export function distanciaKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Ruas não são retas: a distância de rua costuma ser ~30% maior que a linha reta. */
const FATOR_RUA = 1.3;
/** Velocidade média de uma moto elétrica na cidade, para estimar a chegada. */
const VELOCIDADE_MEDIA_KMH = 25;
/** Variação mínima (m) entre as duas leituras para dizer que aproximou ou afastou. */
const VARIACAO_MINIMA_M = 80;
/** Sem comunicação há mais que isso, a posição não é confiável. */
const SEM_SINAL_MS = 15 * 60_000;

export type SituacaoDevolucao = 'NO_PONTO' | 'A_CAMINHO' | 'SE_AFASTANDO' | 'EM_MOVIMENTO' | 'PARADA' | 'SEM_SINAL' | 'SEM_POSICAO' | 'SEM_PONTO';

export interface EntradaDevolucao {
  agora: Date;
  fim: Date;
  raioMetros: number;
  ponto: { lat: number; lng: number } | null;
  posicao: { lat: number; lng: number; velocidadeKmh: number | null; ignicao: boolean | null; em: Date | null } | null;
  /** Posição de alguns minutos antes (para saber se aproxima ou afasta). */
  anterior?: { lat: number; lng: number } | null;
}

export interface AvaliacaoDevolucao {
  situacao: SituacaoDevolucao;
  distanciaM: number | null;
  /** Minutos estimados até o ponto (rua, velocidade média). */
  etaMin: number | null;
  /** Minutos até o fim da locação (negativo = vencida). */
  minutosParaFim: number;
  /** Pela estimativa, não chega ao ponto antes do fim. */
  deveAtrasar: boolean;
  /** 1 = olhar primeiro. */
  prioridade: 1 | 2 | 3;
}

export function avaliarDevolucao(e: EntradaDevolucao): AvaliacaoDevolucao {
  const minutosParaFim = Math.round((e.fim.getTime() - e.agora.getTime()) / 60_000);
  const vencida = minutosParaFim <= 0;
  const base = { minutosParaFim, etaMin: null, distanciaM: null, deveAtrasar: false } as const;
  if (!e.ponto) return { ...base, situacao: 'SEM_PONTO', prioridade: vencida ? 1 : 3 };
  if (!e.posicao) return { ...base, situacao: 'SEM_POSICAO', prioridade: vencida ? 1 : 2 };

  const distanciaM = Math.round(distanciaKm(e.posicao.lat, e.posicao.lng, e.ponto.lat, e.ponto.lng) * 1000);
  if (distanciaM <= e.raioMetros) return { ...base, distanciaM, etaMin: 0, situacao: 'NO_PONTO', prioridade: 3 };

  const etaMin = Math.max(1, Math.round(((distanciaM / 1000) * FATOR_RUA * 60) / VELOCIDADE_MEDIA_KMH));
  const deveAtrasar = !vencida && etaMin > minutosParaFim;
  const semSinal = !e.posicao.em || e.agora.getTime() - e.posicao.em.getTime() > SEM_SINAL_MS;
  const andando = (e.posicao.velocidadeKmh ?? 0) >= 5 || e.posicao.ignicao === true;

  let situacao: SituacaoDevolucao;
  if (semSinal) situacao = 'SEM_SINAL';
  else if (e.anterior) {
    const antesM = distanciaKm(e.anterior.lat, e.anterior.lng, e.ponto.lat, e.ponto.lng) * 1000;
    if (antesM - distanciaM >= VARIACAO_MINIMA_M) situacao = 'A_CAMINHO';
    else if (distanciaM - antesM >= VARIACAO_MINIMA_M) situacao = 'SE_AFASTANDO';
    else situacao = andando ? 'EM_MOVIMENTO' : 'PARADA';
  } else situacao = andando ? 'EM_MOVIMENTO' : 'PARADA';

  const prioridade: 1 | 2 | 3 = vencida || situacao === 'SE_AFASTANDO' || situacao === 'SEM_SINAL' ? 1 : deveAtrasar ? 2 : 3;
  return { situacao, distanciaM, etaMin, minutosParaFim, deveAtrasar, prioridade };
}
