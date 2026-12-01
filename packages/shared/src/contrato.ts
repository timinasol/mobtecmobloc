/**
 * Renderização de template de contrato com variáveis {{caminho.da.variavel}}.
 * Variáveis ausentes geram erro (contrato nunca sai com lacunas).
 */
export function renderizarTemplate(template: string, vars: Record<string, unknown>): string {
  const faltando: string[] = [];
  const out = template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, caminho: string) => {
    const valor = caminho.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), vars);
    if (valor === undefined || valor === null || valor === '') {
      faltando.push(caminho);
      return '';
    }
    return String(valor);
  });
  if (faltando.length) throw new Error(`Variáveis ausentes no contrato: ${[...new Set(faltando)].join(', ')}`);
  return out;
}

export function variaveisDoTemplate(template: string): string[] {
  return [...new Set([...template.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1] as string))];
}
