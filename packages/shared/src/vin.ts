/**
 * Validação de Número de Chassi (VIN — ISO 3779).
 * Regras: 17 caracteres alfanuméricos, sem as letras I, O e Q.
 *
 * O dígito verificador (posição 9) é obrigatório apenas na América do Norte;
 * fabricantes de motos elétricas importadas frequentemente não o seguem,
 * por isso ele NÃO é exigido — apenas exposto em `vinCheckDigitValido`.
 */
export const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/;

export function normalizarVin(vin: string): string {
  return vin.replace(/[\s-]/g, '').toUpperCase();
}

export type VinErro = 'TAMANHO_INVALIDO' | 'CARACTERE_INVALIDO' | 'LETRA_PROIBIDA';

export function validarVin(vinBruto: string): { valido: true; vin: string } | { valido: false; erro: VinErro } {
  const vin = normalizarVin(vinBruto);
  if (vin.length !== 17) return { valido: false, erro: 'TAMANHO_INVALIDO' };
  if (/[IOQ]/.test(vin)) return { valido: false, erro: 'LETRA_PROIBIDA' };
  if (!VIN_REGEX.test(vin)) return { valido: false, erro: 'CARACTERE_INVALIDO' };
  return { valido: true, vin };
}

export function isVinValido(vin: string): boolean {
  return validarVin(vin).valido;
}

const TRANSLITERACAO: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const PESOS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** Verifica o dígito verificador norte-americano (informativo). */
export function vinCheckDigitValido(vinBruto: string): boolean {
  const vin = normalizarVin(vinBruto);
  if (!VIN_REGEX.test(vin)) return false;
  let soma = 0;
  for (let i = 0; i < 17; i++) {
    const c = vin[i] as string;
    const valor = /\d/.test(c) ? Number(c) : (TRANSLITERACAO[c] ?? 0);
    soma += valor * (PESOS[i] as number);
  }
  const resto = soma % 11;
  const esperado = resto === 10 ? 'X' : String(resto);
  return vin[8] === esperado;
}

/** Exibe o chassi parcialmente (ex.: no app do cliente): `•••••••••••123456`. */
export function mascararVin(vin: string, visiveis = 6): string {
  const v = normalizarVin(vin);
  return '•'.repeat(Math.max(0, v.length - visiveis)) + v.slice(-visiveis);
}
