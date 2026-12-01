import { StatusMoto } from './enums';

/**
 * Máquina de estados da moto. Qualquer transição fora desta tabela é proibida.
 *
 *   DISPONIVEL ─▶ RESERVADA ─▶ LOCADA ─▶ DISPONIVEL
 *        │            │          │
 *        ▼            ▼          ▼
 *   MANUTENCAO   BLOQUEADA   SINISTRADA ...
 *
 * Exemplo de regra: MANUTENCAO → LOCADA é proibido (tem que voltar a DISPONIVEL antes).
 */
export const TRANSICOES_MOTO: Readonly<Record<StatusMoto, readonly StatusMoto[]>> = {
  DISPONIVEL: ['RESERVADA', 'LOCADA', 'MANUTENCAO', 'BLOQUEADA', 'SINISTRADA', 'INATIVA'],
  RESERVADA: ['DISPONIVEL', 'LOCADA', 'BLOQUEADA'],
  LOCADA: ['DISPONIVEL', 'BLOQUEADA', 'MANUTENCAO', 'SINISTRADA'],
  BLOQUEADA: ['LOCADA', 'DISPONIVEL', 'MANUTENCAO', 'SINISTRADA'],
  MANUTENCAO: ['DISPONIVEL', 'INATIVA', 'SINISTRADA'],
  SINISTRADA: ['MANUTENCAO', 'INATIVA'],
  INATIVA: ['DISPONIVEL', 'MANUTENCAO'],
};

export function podeTransicionarMoto(de: StatusMoto, para: StatusMoto): boolean {
  if (de === para) return false;
  return TRANSICOES_MOTO[de].includes(para);
}

export function transicoesPermitidas(de: StatusMoto): readonly StatusMoto[] {
  return TRANSICOES_MOTO[de];
}

export class TransicaoInvalidaError extends Error {
  constructor(
    public readonly de: StatusMoto,
    public readonly para: StatusMoto,
  ) {
    super(`Transição de status inválida: ${de} → ${para}`);
    this.name = 'TransicaoInvalidaError';
  }
}

export function assertTransicaoMoto(de: StatusMoto, para: StatusMoto): void {
  if (!podeTransicionarMoto(de, para)) throw new TransicaoInvalidaError(de, para);
}

/** Status em que a moto pode receber uma nova locação. */
export const STATUS_LOCAVEL: StatusMoto = StatusMoto.DISPONIVEL;
