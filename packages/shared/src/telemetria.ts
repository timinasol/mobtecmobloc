/** Conversões de unidade da telemetria. */

export const KNOTS_TO_KMH = 1.852;

export function nosParaKmh(nos: number): number {
  return Math.round(nos * KNOTS_TO_KMH * 10) / 10;
}

/**
 * Curva de descarga de uma bateria: pares [volts, %] em ordem crescente de tensão.
 * Cada modelo de bateria pode ter a sua (configurável por modelo de moto no futuro).
 */
export type CurvaBateria = ReadonlyArray<readonly [number, number]>;

/** Curva aproximada para bateria de lítio 72 V (20S). */
export const CURVA_LITIO_72V: CurvaBateria = [
  [60.0, 0],
  [66.0, 10],
  [70.0, 30],
  [73.0, 50],
  [76.0, 70],
  [79.0, 90],
  [84.0, 100],
];

/** Curva aproximada para bateria de lítio 60 V (16S/17S). */
export const CURVA_LITIO_60V: CurvaBateria = [
  [51.0, 0],
  [55.0, 10],
  [58.0, 30],
  [61.0, 50],
  [63.5, 70],
  [66.0, 90],
  [70.0, 100],
];

/** Converte tensão em % por interpolação linear na curva. */
export function voltsParaPercentual(volts: number, curva: CurvaBateria = CURVA_LITIO_72V): number {
  const primeiro = curva[0];
  const ultimo = curva[curva.length - 1];
  if (!primeiro || !ultimo) throw new Error('Curva de bateria vazia');
  if (volts <= primeiro[0]) return primeiro[1];
  if (volts >= ultimo[0]) return ultimo[1];
  for (let i = 1; i < curva.length; i++) {
    const [v1, p1] = curva[i - 1] as readonly [number, number];
    const [v2, p2] = curva[i] as readonly [number, number];
    if (volts <= v2) return Math.round(p1 + ((volts - v1) / (v2 - v1)) * (p2 - p1));
  }
  return ultimo[1];
}

export const BATERIA_BAIXA_PADRAO = 20;
