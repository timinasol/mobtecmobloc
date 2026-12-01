/**
 * Régua de cobrança (inadimplência). Função pura: dado um pagamento e o "agora",
 * diz qual etapa da régua se aplica. Os jobs executam as ações.
 *
 *   D-2 lembrete → D0 vencimento → atraso (notifica) → D0 + tolerância → BLOQUEIO
 */
export interface ReguaCobranca {
  /** Dias antes do vencimento para lembrete (ex.: [2, 1]). */
  lembretesDiasAntes: number[];
  /** Horas de tolerância após o vencimento antes do bloqueio automático. */
  toleranciaHoras: number;
  /** Bloqueio automático habilitado. */
  bloqueioAutomatico: boolean;
}

export const REGUA_PADRAO: ReguaCobranca = { lembretesDiasAntes: [2, 0], toleranciaHoras: 24, bloqueioAutomatico: true };

export type EtapaCobranca =
  | { etapa: 'NADA' }
  | { etapa: 'LEMBRETE'; diasAntes: number }
  | { etapa: 'ATRASADO'; horasAtraso: number }
  | { etapa: 'BLOQUEAR'; horasAtraso: number };

const H = 3_600_000;
const D = 24 * H;

export function etapaCobranca(vencimento: Date, agora: Date, regua: ReguaCobranca = REGUA_PADRAO): EtapaCobranca {
  const diff = agora.getTime() - vencimento.getTime();
  if (diff >= 0) {
    const horasAtraso = diff / H;
    if (regua.bloqueioAutomatico && horasAtraso >= regua.toleranciaHoras) return { etapa: 'BLOQUEAR', horasAtraso };
    return { etapa: 'ATRASADO', horasAtraso };
  }
  // Faltam N dias "cheios" (arredondado para cima). Faltando < 24 h conta como "0" (vence hoje).
  const diasAntes = Math.ceil(-diff / D) - 1;
  if (regua.lembretesDiasAntes.includes(diasAntes)) return { etapa: 'LEMBRETE', diasAntes };
  return { etapa: 'NADA' };
}

/** Formata centavos como BRL. */
export function formatarBRL(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
