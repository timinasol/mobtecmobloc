/**
 * Trava de segurança do bloqueio remoto.
 *
 * Um bloqueio (corte de motor) só pode ser enviado se a moto estiver parada:
 * ignição desligada OU velocidade abaixo do limite (padrão 5 km/h).
 * Desbloqueio é sempre permitido.
 */
export interface EstadoMovimento {
  speedKmh: number | null | undefined;
  ignition: boolean | null | undefined;
}

export type MotivoBloqueioNegado = 'EM_MOVIMENTO' | 'TELEMETRIA_INDISPONIVEL';

export type DecisaoBloqueio =
  | { permitido: true }
  | { permitido: false; motivo: MotivoBloqueioNegado };

export const BLOCK_MAX_SPEED_KMH_PADRAO = 5;

export function avaliarSegurancaBloqueio(
  estado: EstadoMovimento | null,
  maxSpeedKmh: number = BLOCK_MAX_SPEED_KMH_PADRAO,
): DecisaoBloqueio {
  if (!estado) return { permitido: false, motivo: 'TELEMETRIA_INDISPONIVEL' };
  if (estado.ignition === false) return { permitido: true };
  if (estado.speedKmh === null || estado.speedKmh === undefined) {
    return { permitido: false, motivo: 'TELEMETRIA_INDISPONIVEL' };
  }
  return estado.speedKmh < maxSpeedKmh ? { permitido: true } : { permitido: false, motivo: 'EM_MOVIMENTO' };
}
