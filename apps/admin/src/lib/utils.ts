import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const brl = (centavos: number | null | undefined) =>
  ((centavos ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const dataHora = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

export const data = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');

export const reaisParaCentavos = (v: string) => Math.round(Number(v.replace(/\./g, '').replace(',', '.')) * 100);
