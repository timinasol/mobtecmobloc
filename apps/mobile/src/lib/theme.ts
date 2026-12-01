/** Tokens da marca (espelham @mobloc/ui). */
export const cores = {
  navy: '#2B3A58',
  azul: '#2E66A5',
  amarelo: '#FCC917',
  bg: '#F7F7F7',
  branco: '#FFFFFF',
  borda: '#E3E6EC',
  muted: '#6B7489',
  verde: '#2E9E5B',
  vermelho: '#D64545',
};

export function corVidaUtil(pct: number) {
  if (pct >= 90) return cores.vermelho;
  if (pct >= 70) return cores.amarelo;
  return cores.verde;
}

export const brl = (c: number | null | undefined) => ((c ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const data = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');
export const dataHora = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
