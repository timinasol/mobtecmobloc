import { z } from 'zod';

/**
 * Prova de vida da selfie do cadastro (detecção de rosto no próprio celular: MediaPipe no
 * navegador do webapp; selfies antigas vieram do app com Google ML Kit).
 *
 * O webapp pede desafios sorteados (piscar, sorrir, virar o rosto) e só tira a selfie final com o
 * rosto de frente depois de todos cumpridos. Uma foto impressa ou exibida em outra tela não pisca
 * nem muda de expressão sob comando, então não passa. Regras puras: o app as aplica a cada quadro
 * e a API confere o resumo enviado (`provaVidaSchema`).
 */
export const DESAFIOS_VIDA = ['PISCAR', 'SORRIR', 'VIRAR_ROSTO'] as const;
export type DesafioVida = (typeof DESAFIOS_VIDA)[number];

export const INSTRUCAO_DESAFIO: Record<DesafioVida, string> = {
  PISCAR: 'Pisque os olhos',
  SORRIR: 'Dê um sorriso',
  VIRAR_ROSTO: 'Vire o rosto devagar para um lado',
};

/** Leitura de um quadro: o que o detector viu. Probabilidades de 0 a 1; `yaw` em graus. */
export interface LeituraRosto {
  rostos: number;
  /** Largura do rosto ÷ menor lado da imagem (0 a 1). */
  tamanho?: number;
  olhoEsquerdo?: number;
  olhoDireito?: number;
  sorriso?: number;
  yaw?: number;
}

export const LIMIARES_VIDA = {
  tamanhoMinimo: 0.25,
  olhoAberto: 0.7,
  olhoFechado: 0.3,
  sorriso: 0.75,
  semSorriso: 0.3,
  giroMinimoGraus: 20,
  frontalMaxGraus: 12,
} as const;

export type ProblemaRosto = 'NENHUM_ROSTO' | 'MAIS_DE_UM_ROSTO' | 'APROXIME' | null;

export const MENSAGEM_PROBLEMA: Record<Exclude<ProblemaRosto, null>, string> = {
  NENHUM_ROSTO: 'Posicione o rosto dentro do círculo',
  MAIS_DE_UM_ROSTO: 'Só uma pessoa na câmera',
  APROXIME: 'Aproxime o rosto da câmera',
};

/** Exatamente um rosto, grande o bastante. */
export function problemaRosto(l: LeituraRosto): ProblemaRosto {
  if (l.rostos === 0) return 'NENHUM_ROSTO';
  if (l.rostos > 1) return 'MAIS_DE_UM_ROSTO';
  if ((l.tamanho ?? 0) < LIMIARES_VIDA.tamanhoMinimo) return 'APROXIME';
  return null;
}

const olhosAbertos = (l: LeituraRosto) => Math.min(l.olhoEsquerdo ?? 0, l.olhoDireito ?? 0) >= LIMIARES_VIDA.olhoAberto;
const olhosFechados = (l: LeituraRosto) => Math.max(l.olhoEsquerdo ?? 1, l.olhoDireito ?? 1) <= LIMIARES_VIDA.olhoFechado;

/** Rosto de frente, olhos abertos, expressão neutra: o quadro que vira a selfie final. */
export function rostoFrontal(l: LeituraRosto): boolean {
  return problemaRosto(l) === null && Math.abs(l.yaw ?? 90) <= LIMIARES_VIDA.frontalMaxGraus && olhosAbertos(l);
}

/**
 * Estado de um desafio. Cada um exige uma TRANSIÇÃO a partir de um quadro neutro
 * (olhos abertos → fechados; sem sorriso → sorriso; de frente → virado), para que uma
 * foto parada que já mostre o gesto não conte.
 */
export interface EstadoDesafio {
  desafio: DesafioVida;
  viuNeutro: boolean;
  concluido: boolean;
}

export const novoEstado = (desafio: DesafioVida): EstadoDesafio => ({ desafio, viuNeutro: false, concluido: false });

export function avancarDesafio(e: EstadoDesafio, l: LeituraRosto): EstadoDesafio {
  if (e.concluido || problemaRosto(l) !== null) return e;
  const yaw = Math.abs(l.yaw ?? 0);
  const neutro =
    e.desafio === 'PISCAR' ? olhosAbertos(l)
      : e.desafio === 'SORRIR' ? (l.sorriso ?? 1) <= LIMIARES_VIDA.semSorriso
        : yaw <= LIMIARES_VIDA.frontalMaxGraus;
  const gesto =
    e.desafio === 'PISCAR' ? olhosFechados(l)
      : e.desafio === 'SORRIR' ? (l.sorriso ?? 0) >= LIMIARES_VIDA.sorriso
        : yaw >= LIMIARES_VIDA.giroMinimoGraus;
  if (!e.viuNeutro) return neutro ? { ...e, viuNeutro: true } : e;
  return gesto ? { ...e, concluido: true } : e;
}

/** Sorteia `n` desafios distintos em ordem aleatória (rng injetável para testes). */
export function sortearDesafios(n = 2, rng: () => number = Math.random): DesafioVida[] {
  const pool = [...DESAFIOS_VIDA];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, Math.min(n, pool.length));
}

/** Resumo enviado com a selfie; a API recusa selfie sem prova de vida válida. */
export const provaVidaSchema = z.object({
  /** `web-1` = webapp (MediaPipe); `mlkit-1` = app Android/iOS antigo. */
  versao: z.enum(['web-1', 'mlkit-1']),
  desafios: z.array(z.enum(DESAFIOS_VIDA)).min(2).refine((d) => new Set(d).size === d.length, 'Desafios repetidos'),
  quadrosAnalisados: z.number().int().min(3).max(2000),
  duracaoMs: z.number().int().min(1500, 'Prova de vida rápida demais').max(300_000),
  concluidaEm: z.string().datetime(),
});
export type ProvaVida = z.infer<typeof provaVidaSchema>;

/**
 * Selfie tirada pela equipe com o cliente presente (cadastro no painel). Fica no mesmo campo `provaVida`
 * do documento, mas registra quem conferiu o rosto em pessoa em vez dos desafios do app.
 */
export const conferenciaPresencialSchema = z.object({
  versao: z.literal('presencial-1'),
  conferidoPorId: z.string(),
  conferidoPorNome: z.string(),
  conferidoEm: z.string().datetime(),
});
export type ConferenciaPresencial = z.infer<typeof conferenciaPresencialSchema>;
