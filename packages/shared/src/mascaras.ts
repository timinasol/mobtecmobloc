/**
 * Máscaras de digitação para formulários (app e painel). Aceitam qualquer entrada,
 * mantêm só os dígitos e devolvem o valor formatado parcial — funcionam com teclado numérico,
 * que no Android não tem "/" nem "-".
 */
const digitos = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max);

/** 14081997 → 14/08/1997 */
export function mascaraData(v: string): string {
  const d = digitos(v, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** 11090697660 → 110.906.976-60 */
export function mascaraCpf(v: string): string {
  const d = digitos(v, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** 34984412653 → (34) 98441-2653; 3432101234 → (34) 3210-1234 */
export function mascaraTelefone(v: string): string {
  const d = digitos(v, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  const corpo = d.slice(2);
  const corte = d.length === 11 ? 5 : 4;
  return corpo.length <= corte ? `(${d.slice(0, 2)}) ${corpo}` : `(${d.slice(0, 2)}) ${corpo.slice(0, corte)}-${corpo.slice(corte)}`;
}

/** 38400000 → 38400-000 */
export function mascaraCep(v: string): string {
  const d = digitos(v, 8);
  return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`;
}

/** DD/MM/AAAA que existe no calendário (rejeita 31/02 etc.). */
export function isDataBrValida(v: string): boolean {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  if (!m) return false;
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  return dt.getUTCFullYear() === ano && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === dia && ano >= 1900;
}

/** Só dígitos, com limite (CNH 11, IMEI 15, CVV 4…). */
export function apenasDigitos(v: string, max = 50): string {
  return digitos(v, max);
}

/** 12345678000190 → 12.345.678/0001-90 */
export function mascaraCnpj(v: string): string {
  const d = digitos(v, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Número do cartão em blocos de 4 (até 19 dígitos). */
export function mascaraCartao(v: string): string {
  return digitos(v, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** 0828 → 08/28 */
export function mascaraValidadeCartao(v: string): string {
  const d = digitos(v, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}/${d.slice(2)}`;
}

/** Valor em reais digitado como caixa registradora: 24900 → 249,00; 123456 → 1.234,56. */
export function mascaraMoeda(v: string): string {
  const d = digitos(v, 12).replace(/^0+(?=\d)/, '');
  if (!d) return '';
  const centavos = d.padStart(3, '0');
  const inteiro = centavos.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${inteiro},${centavos.slice(-2)}`;
}

/** Chassi: maiúsculas, só letras e números, sem I/O/Q, até 17. */
export function mascaraVin(v: string): string {
  return v.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '').slice(0, 17);
}

/** UF: 2 letras maiúsculas. */
export function mascaraUf(v: string): string {
  return v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
}

/** Campo "CPF ou e-mail": formata como CPF enquanto só houver dígitos/pontuação. */
export function mascaraLogin(v: string): string {
  return /^[\d.\-\s]+$/.test(v) ? mascaraCpf(v) : v;
}

/** Campo único de CPF ou CNPJ: até 11 dígitos formata como CPF, acima disso como CNPJ. */
export function mascaraCpfOuCnpj(v: string): string {
  return digitos(v, 14).length <= 11 ? mascaraCpf(v) : mascaraCnpj(v);
}
