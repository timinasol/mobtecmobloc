import { z } from 'zod';
import { TipoCartao } from './enums';

/** Formas aceitas no balcão (boleto não é mais oferecido). */
export const FORMAS_BALCAO = ['DINHEIRO', 'PIX', 'CARTAO'] as const;
export type FormaBalcao = (typeof FORMAS_BALCAO)[number];

/** Formas que o cliente pode escolher para gerar a cobrança online (app/painel). */
export const FORMAS_ONLINE = ['PIX', 'CARTAO'] as const;

export const BANDEIRAS_CARTAO = ['Visa', 'Mastercard', 'Elo', 'Hipercard', 'American Express', 'Outra'] as const;
export const MAX_PARCELAS = 12;

export const parteRecebimentoSchema = z
  .object({
    metodo: z.enum(FORMAS_BALCAO),
    valorCentavos: z.number().int().min(1),
    /** Só cartão. */
    tipoCartao: z.nativeEnum(TipoCartao).optional(),
    parcelas: z.number().int().min(1).max(MAX_PARCELAS).optional(),
    bandeira: z.string().trim().max(30).optional(),
    /** Código de autorização / NSU do comprovante da maquininha. */
    autorizacao: z.string().trim().max(40).optional(),
    /** Só dinheiro: quanto o cliente entregou (para o troco). */
    valorRecebidoCentavos: z.number().int().min(1).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.metodo === 'CARTAO' && !p.tipoCartao) ctx.addIssue({ code: 'custom', path: ['tipoCartao'], message: 'Escolha crédito ou débito' });
    if (p.metodo === 'CARTAO' && p.tipoCartao === 'DEBITO' && (p.parcelas ?? 1) > 1) ctx.addIssue({ code: 'custom', path: ['parcelas'], message: 'Débito é sempre à vista' });
    if (p.metodo !== 'CARTAO' && (p.tipoCartao || (p.parcelas ?? 1) > 1)) ctx.addIssue({ code: 'custom', path: ['metodo'], message: 'Crédito, débito e parcelas só valem para cartão' });
    if (p.metodo === 'DINHEIRO' && p.valorRecebidoCentavos !== undefined && p.valorRecebidoCentavos < p.valorCentavos) {
      ctx.addIssue({ code: 'custom', path: ['valorRecebidoCentavos'], message: 'O valor entregue é menor que o valor em dinheiro' });
    }
    if (p.metodo !== 'DINHEIRO' && p.valorRecebidoCentavos !== undefined) ctx.addIssue({ code: 'custom', path: ['valorRecebidoCentavos'], message: 'Troco só existe em dinheiro' });
  });
export type ParteRecebimento = z.infer<typeof parteRecebimentoSchema>;

export interface ResumoRecebimento {
  totalCentavos: number;
  trocoCentavos: number;
  diferencaCentavos: number; // total - devido (negativo = falta; positivo = sobra)
  metodo: 'DINHEIRO' | 'PIX' | 'CARTAO' | 'MULTIPLO';
}

/** Soma as partes, calcula o troco e a forma resumida (MULTIPLO quando há mais de uma forma). */
export function resumirRecebimento(devidoCentavos: number, partes: readonly ParteRecebimento[]): ResumoRecebimento {
  const totalCentavos = partes.reduce((s, p) => s + p.valorCentavos, 0);
  const trocoCentavos = partes.reduce((s, p) => s + (p.metodo === 'DINHEIRO' && p.valorRecebidoCentavos ? p.valorRecebidoCentavos - p.valorCentavos : 0), 0);
  const formas = new Set(partes.map((p) => p.metodo));
  const metodo = formas.size === 1 ? partes[0]!.metodo : 'MULTIPLO';
  return { totalCentavos, trocoCentavos, diferencaCentavos: totalCentavos - devidoCentavos, metodo };
}

/** Texto curto de uma parte: "Cartão de crédito 3x (Visa)", "Dinheiro (troco R$ 5,00)". */
export function descreverParte(p: Pick<ParteRecebimento, 'metodo' | 'tipoCartao' | 'parcelas' | 'bandeira'>): string {
  if (p.metodo === 'PIX') return 'PIX';
  if (p.metodo === 'DINHEIRO') return 'Dinheiro';
  const tipo = p.tipoCartao === 'DEBITO' ? 'Cartão de débito' : 'Cartão de crédito';
  const parc = p.tipoCartao === 'CREDITO' && (p.parcelas ?? 1) > 1 ? ` ${p.parcelas}x` : p.tipoCartao === 'CREDITO' ? ' à vista' : '';
  return `${tipo}${parc}${p.bandeira ? ` (${p.bandeira})` : ''}`;
}
