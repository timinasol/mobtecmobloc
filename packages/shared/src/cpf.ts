/** Validação de CPF (dígitos verificadores). */
export function normalizarCpf(cpf: string): string {
  return cpf.replace(/\D/g, '');
}

export function isCpfValido(entrada: string): boolean {
  const cpf = normalizarCpf(entrada);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (base: string, pesoInicial: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = dv(cpf.slice(0, 9), 10);
  const d2 = dv(cpf.slice(0, 10), 11);
  return d1 === Number(cpf[9]) && d2 === Number(cpf[10]);
}

export function formatarCpf(cpf: string): string {
  const c = normalizarCpf(cpf).padStart(11, '0');
  return `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;
}

/** Validação de CNPJ (dígitos verificadores). */
export function isCnpjValido(entrada: string): boolean {
  const cnpj = entrada.replace(/\D/g, '');
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((acc, p, i) => acc + Number(base[i]) * p, 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(cnpj.slice(0, 12)) === Number(cnpj[12]) && dv(cnpj.slice(0, 13)) === Number(cnpj[13]);
}

/** CPF (11 dígitos) ou CNPJ (14 dígitos), com ou sem pontuação. */
export function isCpfOuCnpjValido(entrada: string): boolean {
  const d = entrada.replace(/\D/g, '');
  return d.length === 11 ? isCpfValido(d) : d.length === 14 ? isCnpjValido(d) : false;
}
