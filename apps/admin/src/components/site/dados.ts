import { brl } from '@/lib/utils';

// Conteúdo do site institucional (Araguari/MG). Valores em centavos.

export const WHATSAPP_NUMERO = '5534998070274';
export const WHATSAPP_EXIBICAO = '(34) 99807-0274';
export const CIDADE = 'Araguari, MG';

export function linkWhatsApp(mensagem = 'Olá! Quero alugar uma moto elétrica da Mobloc.') {
  return `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(mensagem)}`;
}

export interface CorMoto {
  id: 'azul' | 'vermelha' | 'preta' | 'branca';
  nome: string;
  hex: string;
  imagem: string;
}

export const CORES: CorMoto[] = [
  { id: 'azul', nome: 'Azul', hex: '#1F47C8', imagem: '/motos/moto-azul.webp' },
  { id: 'vermelha', nome: 'Vermelha', hex: '#D3202A', imagem: '/motos/moto-vermelha.webp' },
  { id: 'preta', nome: 'Preta', hex: '#16181D', imagem: '/motos/moto-preta.webp' },
  { id: 'branca', nome: 'Branca', hex: '#F2F3F5', imagem: '/motos/moto-branca.webp' },
];

/** Dimensões dos recortes (todos ~0,57 de proporção). */
export const MOTO_LARGURA = 842;
export const MOTO_ALTURA = 1471;

export interface PlanoPeriodo {
  nome: string;
  valor: number;
  periodo: string;
  porDia: number;
  destaque?: string;
}

export const PLANOS_PERIODO: PlanoPeriodo[] = [
  { nome: 'Diária', valor: 6000, periodo: 'por dia', porDia: 6000 },
  { nome: 'Semanal', valor: 31000, periodo: 'por 7 dias', porDia: 4400 },
  { nome: 'Quinzenal', valor: 59000, periodo: 'por 15 dias', porDia: 4200 },
  { nome: 'Mensal', valor: 110000, periodo: 'por 30 dias', porDia: 3700, destaque: 'Mais econômico' },
];

export const CAUCAO = { valor: 60000, parcelas: 3 };

export interface PlanoHora {
  nome: string;
  valor: number;
  detalhe: string;
}

export const PLANOS_HORA: PlanoHora[] = [
  { nome: '1ª hora', valor: 1500, detalhe: 'Para um rolê rápido' },
  { nome: 'Hora adicional', valor: 1200, detalhe: 'Cobrada após a 1ª hora' },
  { nome: 'Pacote 4 horas', valor: 4000, detalhe: 'Sai R$ 10 por hora' },
  { nome: 'Diária (a partir de 8 h)', valor: 6000, detalhe: 'Sai R$ 7,50 por hora' },
];

export const GARANTIA_HORA = 30000;

/** Valor em reais sem centavos quando redondo (ex.: "R$ 60", "R$ 7,50"). */
export const reais = (centavos: number) => brl(centavos).replace(/,00$/, '');

/**
 * Dados do controlador exibidos nas páginas legais. Preencha razão social, CNPJ e o
 * e-mail do encarregado (DPO); enquanto vazios, as páginas mostram só o WhatsApp.
 * TODO(config): dados reais da empresa.
 */
export const EMPRESA: { razaoSocial: string | null; cnpj: string | null; emailPrivacidade: string | null } = {
  razaoSocial: null,
  cnpj: null,
  emailPrivacidade: null,
};
export const DOCUMENTOS_ATUALIZADOS_EM = '10 de dezembro de 2026';
