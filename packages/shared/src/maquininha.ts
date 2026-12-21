import { z } from 'zod';
import { FormaMaquininha } from './enums';
import { MAX_PARCELAS, type ParteRecebimento } from './recebimento';

/**
 * Maquininha Cielo Smart pela integração remota (Order Manager):
 * https://docs.cielo.com.br/cielo-smart/docs/fluxo-e-status-do-pedido
 * O painel cria um pedido; ele aparece no app "Pedidos" da maquininha; o cliente paga; a Cielo notifica e/ou
 * a consulta do pedido traz as transações confirmadas (bandeira, autorização, NSU, crédito/débito/PIX, parcelas).
 */

/** Uma maquininha cadastrada na integração: nome que a equipe reconhece + número lógico do terminal. */
export interface TerminalMaquininha {
  nome: string;
  numero: string;
}

/**
 * Lê o campo "Maquininhas" da integração: `Balcão=1234567-8; Loja 2=7654321-0` (separadas por ; , ou quebra de linha).
 * Sem nome, o próprio número vira o nome. Números repetidos são ignorados.
 */
export function lerTerminaisMaquininha(texto: string | undefined | null): TerminalMaquininha[] {
  const vistos = new Set<string>();
  const out: TerminalMaquininha[] = [];
  for (const pedaco of (texto ?? '').split(/[;,\n]/)) {
    const t = pedaco.trim();
    if (!t) continue;
    const [a, b] = t.includes('=') ? t.split('=', 2) : ['', t];
    const numero = (b ?? '').trim();
    if (!numero || vistos.has(numero)) continue;
    vistos.add(numero);
    out.push({ nome: (a ?? '').trim() || numero, numero });
  }
  return out;
}

/** Número lógico do terminal: dígitos, com ou sem o dígito verificador após o hífen (ex.: 1234567-8). */
export const NUMERO_TERMINAL_RE = /^\d{4,12}(-\d)?$/;

/** Erro de cada maquininha mal escrita (para a validação da integração). */
export function validarTerminaisMaquininha(texto: string | undefined | null): string | null {
  for (const t of lerTerminaisMaquininha(texto)) {
    if (!NUMERO_TERMINAL_RE.test(t.numero)) return `“${t.numero}” não parece um número lógico de maquininha (ex.: 1234567-8)`;
  }
  return null;
}

export type ParcelamentoCielo = 'loja' | 'adm';

/**
 * `payment_code` e `installments` do pedido. Sem forma, a maquininha pergunta (o código é opcional na API).
 * Valores aceitos: https://docs.cielo.com.br/cielo-smart/docs/valores-aceitos-no-campo-paymentcode
 */
export function codigoPagamentoCielo(forma: FormaMaquininha | null | undefined, parcelas: number, parcelamento: ParcelamentoCielo = 'loja'): { payment_code?: string; installments?: number } {
  if (!forma) return {};
  if (forma === 'PIX') return { payment_code: 'PIX', installments: 0 };
  if (forma === 'DEBITO') return { payment_code: 'DEBITO_AVISTA', installments: 0 };
  if (parcelas > 1) return { payment_code: parcelamento === 'adm' ? 'CREDITO_PARCELADO_ADM' : 'CREDITO_PARCELADO_LOJA', installments: parcelas };
  return { payment_code: 'CREDITO_AVISTA', installments: 0 };
}

export const cobrarMaquininhaSchema = z
  .object({
    pagamentoId: z.string().min(1),
    valorCentavos: z.number().int().min(1),
    /** Vazio: o cliente escolhe crédito, débito ou PIX na maquininha. */
    forma: z.nativeEnum(FormaMaquininha).nullish(),
    parcelas: z.number().int().min(1).max(MAX_PARCELAS).default(1),
    /** Número lógico de uma das maquininhas cadastradas; vazio = todas do estabelecimento. */
    terminal: z.string().trim().max(20).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.forma !== 'CREDITO' && v.parcelas > 1) ctx.addIssue({ code: 'custom', path: ['parcelas'], message: 'Parcelas só no crédito' });
  });
export type CobrarMaquininhaInput = z.infer<typeof cobrarMaquininhaSchema>;

// ─── Leitura do pedido devolvido pela Cielo ───

/** Formato tolerante: a Cielo avisa que campos podem mudar e usa snake_case e camelCase em lugares diferentes. */
interface TransacaoCielo {
  id?: string;
  status?: string;
  transaction_type?: string;
  transactionType?: string;
  amount?: number | string;
  authorization_code?: string | number;
  authorizationCode?: string | number;
  number?: string | number;
  terminal_number?: string | number;
  terminalNumber?: string | number;
  card?: { brand?: string; mask?: string | number };
  payment_fields?: Record<string, unknown>;
  paymentFields?: Record<string, unknown>;
}

export interface PagamentoNaMaquininha {
  /** Soma das transações de pagamento confirmadas menos os cancelamentos confirmados. */
  valorPagoCentavos: number;
  /** Última transação de pagamento confirmada (a que fecha o pedido). */
  forma: FormaMaquininha | null;
  parcelas: number;
  bandeira: string | null;
  cartaoFinal: string | null;
  autorizacao: string | null;
  nsu: string | null;
  terminal: string | null;
  /** Status do pedido na Cielo (DRAFT, ENTERED, PAID, CLOSED, RE-ENTERED). */
  statusPedido: string | null;
}

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/\D/g, '')) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const txt = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() || null : null);

const BANDEIRAS: Record<string, string> = {
  VISA: 'Visa',
  MASTER: 'Mastercard',
  MASTERCARD: 'Mastercard',
  MAESTRO: 'Mastercard',
  ELO: 'Elo',
  HIPER: 'Hipercard',
  HIPERCARD: 'Hipercard',
  AMEX: 'American Express',
  'AMERICAN EXPRESS': 'American Express',
  AMERICANEXPRESS: 'American Express',
};

/** "MASTERCARD" → "Mastercard"; desconhecida fica com a 1ª letra maiúscula. */
export function nomeBandeira(brand: string | null | undefined): string | null {
  const b = (brand ?? '').trim();
  if (!b) return null;
  return BANDEIRAS[b.toUpperCase()] ?? (b.charAt(0).toUpperCase() + b.slice(1).toLowerCase()).slice(0, 30);
}

/** Interpreta o pedido (GET /orders/{id} ou a notificação) e devolve o que foi pago. */
// TODO(cielo): confirmar em produção os valores de primary_product_name e number_of_quotas nas transações.
export function lerPedidoCielo(pedido: unknown): PagamentoNaMaquininha {
  const p = (pedido ?? {}) as { status?: string; transactions?: TransacaoCielo[] };
  const transacoes = Array.isArray(p.transactions) ? p.transactions : [];
  const confirmadas = transacoes.filter((t) => String(t.status ?? '').toUpperCase() === 'CONFIRMED');
  const tipo = (t: TransacaoCielo) => String(t.transaction_type ?? t.transactionType ?? 'PAYMENT').toUpperCase();
  const pagamentos = confirmadas.filter((t) => tipo(t) === 'PAYMENT');
  const cancelamentos = confirmadas.filter((t) => tipo(t) === 'CANCELLATION');
  const valorPagoCentavos = Math.max(0, pagamentos.reduce((s, t) => s + num(t.amount), 0) - cancelamentos.reduce((s, t) => s + num(t.amount), 0));

  const ultima = pagamentos[pagamentos.length - 1];
  const campos = (ultima?.payment_fields ?? ultima?.paymentFields ?? {}) as Record<string, unknown>;
  const produto = String(campos.primary_product_name ?? campos.primaryProductName ?? '').toUpperCase();
  const forma: FormaMaquininha | null = produto.includes('PIX') ? 'PIX' : produto.includes('DEBITO') || produto.includes('DÉBITO') ? 'DEBITO' : produto.includes('CREDITO') || produto.includes('CRÉDITO') ? 'CREDITO' : null;
  const quotas = num(campos.number_of_quotas ?? campos.numberOfQuotas);
  const mascara = txt(ultima?.card?.mask);

  return {
    valorPagoCentavos,
    forma,
    parcelas: forma === 'CREDITO' && quotas > 1 ? Math.min(quotas, MAX_PARCELAS) : 1,
    bandeira: forma === 'PIX' ? null : nomeBandeira(txt(ultima?.card?.brand)),
    cartaoFinal: mascara ? mascara.replace(/\D/g, '').slice(-4) || null : null,
    autorizacao: txt(ultima?.authorization_code ?? ultima?.authorizationCode),
    nsu: txt(ultima?.number),
    terminal: txt(ultima?.terminal_number ?? ultima?.terminalNumber),
    statusPedido: txt(p.status)?.toUpperCase() ?? null,
  };
}

/** A cobrança paga vira uma forma do recebimento no balcão (mesmo registro da baixa manual). */
export function parteDaMaquininha(c: {
  valorCentavos: number;
  valorPagoCentavos?: number | null;
  formaPaga?: FormaMaquininha | null;
  forma?: FormaMaquininha | null;
  parcelasPagas?: number | null;
  bandeira?: string | null;
  nsu?: string | null;
  autorizacao?: string | null;
}): ParteRecebimento {
  const forma = c.formaPaga ?? c.forma ?? 'CREDITO';
  const valorCentavos = c.valorPagoCentavos ?? c.valorCentavos;
  const codigo = [c.nsu ? `NSU ${c.nsu}` : null, c.autorizacao ? `Aut ${c.autorizacao}` : null].filter(Boolean).join(' · ').slice(0, 40) || undefined;
  if (forma === 'PIX') return { metodo: 'PIX', valorCentavos, ...(codigo ? { autorizacao: codigo } : {}) };
  return {
    metodo: 'CARTAO',
    valorCentavos,
    tipoCartao: forma,
    parcelas: forma === 'DEBITO' ? 1 : Math.max(1, c.parcelasPagas ?? 1),
    ...(c.bandeira ? { bandeira: c.bandeira } : {}),
    ...(codigo ? { autorizacao: codigo } : {}),
  };
}

/** Rótulo para a equipe: "Crédito 3x", "Débito", "PIX", "Cliente escolhe". */
export function rotuloFormaMaquininha(forma: FormaMaquininha | null | undefined, parcelas = 1): string {
  if (forma === 'PIX') return 'PIX';
  if (forma === 'DEBITO') return 'Débito';
  if (forma === 'CREDITO') return parcelas > 1 ? `Crédito ${parcelas}x` : 'Crédito à vista';
  return 'Cliente escolhe na maquininha';
}
