import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { mascaraTelefone } from '@mobloc/shared';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const brl = (centavos: number | null | undefined) =>
  ((centavos ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const dataHora = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

export const data = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');
export const hora = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—');

export const reaisParaCentavos = (v: string) => Math.round(Number(v.replace(/\./g, '').replace(',', '.')) * 100);

/** Telefone do WhatsApp (553499998888) → (34) 99999-8888; fora do Brasil fica +código. */
export function telefoneLegivel(t: string): string {
  const d = t.replace(/\D/g, '');
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return mascaraTelefone(d.slice(2));
  return `+${d}`;
}
