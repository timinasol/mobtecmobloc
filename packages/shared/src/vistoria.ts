import { normalizarVin } from './vin';

/** Checklist padrão da vistoria (entrega e devolução). */
export const CHECKLIST_PADRAO = [
  'PNEUS',
  'FREIOS',
  'FAROIS',
  'RETROVISORES',
  'CARENAGEM',
  'BATERIA',
  'CARREGADOR',
  'CHAVE',
  'ACESSORIOS',
] as const;
export type ItemChecklist = (typeof CHECKLIST_PADRAO)[number];

/** Fotos obrigatórias — inclui a foto do chassi gravado. */
export const FOTOS_OBRIGATORIAS = ['FRENTE', 'TRASEIRA', 'LATERAL_ESQUERDA', 'LATERAL_DIREITA', 'PAINEL', 'CHASSI'] as const;
export type PosicaoFoto = (typeof FOTOS_OBRIGATORIAS)[number];

export interface ChecklistEntrada {
  item: string;
  ok: boolean;
  observacao?: string | null;
}

export interface ProblemaVistoria {
  codigo: 'CHASSI_DIVERGENTE' | 'FOTO_OBRIGATORIA_AUSENTE' | 'ITEM_CHECKLIST_AUSENTE';
  detalhe: string;
}

/** Valida uma vistoria: chassi conferido igual ao da moto, fotos e checklist completos. */
export function validarVistoria(input: {
  chassiMoto: string;
  chassiConferido: string;
  posicoesFotos: string[];
  checklist: ChecklistEntrada[];
}): ProblemaVistoria[] {
  const problemas: ProblemaVistoria[] = [];
  if (normalizarVin(input.chassiConferido) !== normalizarVin(input.chassiMoto)) {
    problemas.push({ codigo: 'CHASSI_DIVERGENTE', detalhe: `Conferido ${input.chassiConferido} ≠ cadastrado ${input.chassiMoto}` });
  }
  for (const pos of FOTOS_OBRIGATORIAS) {
    if (!input.posicoesFotos.includes(pos)) problemas.push({ codigo: 'FOTO_OBRIGATORIA_AUSENTE', detalhe: pos });
  }
  const itens = new Set(input.checklist.map((c) => c.item.toUpperCase()));
  for (const item of CHECKLIST_PADRAO) {
    if (!itens.has(item)) problemas.push({ codigo: 'ITEM_CHECKLIST_AUSENTE', detalhe: item });
  }
  return problemas;
}

export interface DiferencaVistoria {
  item: string;
  observacaoEntrega: string | null;
  observacaoDevolucao: string | null;
}

/** Itens OK na entrega e com problema na devolução — candidatos a avaria. */
export function compararVistorias(entrega: ChecklistEntrada[], devolucao: ChecklistEntrada[]): DiferencaVistoria[] {
  const mapaEntrega = new Map(entrega.map((c) => [c.item.toUpperCase(), c]));
  return devolucao
    .filter((d) => !d.ok && mapaEntrega.get(d.item.toUpperCase())?.ok !== false)
    .map((d) => ({
      item: d.item.toUpperCase(),
      observacaoEntrega: mapaEntrega.get(d.item.toUpperCase())?.observacao ?? null,
      observacaoDevolucao: d.observacao ?? null,
    }));
}
