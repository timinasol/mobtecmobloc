import { rotuloMotoCliente } from '@mobloc/shared';

/** Campos da moto que o cliente nunca vê: identificação interna e do veículo. */
const OCULTOS = ['chassi', 'nome', 'modelo', 'marca', 'ano', 'numeroMotor', 'imeiRastreador', 'checkinToken', 'placa'] as const;
type Oculto = (typeof OCULTOS)[number];

/**
 * Moto como o cliente vê no app: "Veículo Preto - Mobloc" (só a cor e a marca da locadora).
 * Chassi, nome interno, modelo e rastreador ficam só no painel da equipe.
 */
export function motoParaCliente<T extends { cor: string | null }>(m: T): Omit<T, Oculto> & { nome: string } {
  const r: Record<string, unknown> = { ...m };
  for (const k of OCULTOS) delete r[k];
  return { ...(r as Omit<T, Oculto>), nome: rotuloMotoCliente(m.cor) };
}
