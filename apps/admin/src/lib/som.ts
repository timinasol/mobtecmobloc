'use client';

/**
 * Som dos avisos do painel, gerado no navegador (Web Audio, sem arquivo). Os navegadores só tocam som
 * depois de um clique ou toque na página: `prepararSom` fica escutando o primeiro gesto e libera o áudio.
 */
const CHAVE = 'mobloc.painel.som';
let ctx: AudioContext | null = null;

type Gravidade = 'INFO' | 'ATENCAO' | 'CRITICO' | string;

function contexto(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  ctx ??= new C();
  return ctx;
}

export function somLigado(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(CHAVE) !== 'desligado';
}

export function definirSom(ligado: boolean) {
  window.localStorage.setItem(CHAVE, ligado ? 'ligado' : 'desligado');
  if (ligado) void contexto()?.resume();
}

/** Libera o áudio no primeiro clique/toque/tecla (exigência dos navegadores). Devolve a função que desliga. */
export function prepararSom(): () => void {
  const liberar = () => void contexto()?.resume();
  const opts = { once: true, passive: true } as const;
  window.addEventListener('pointerdown', liberar, opts);
  window.addEventListener('keydown', liberar, opts);
  return () => {
    window.removeEventListener('pointerdown', liberar);
    window.removeEventListener('keydown', liberar);
  };
}

/** true quando o navegador ainda não deixou tocar (ninguém clicou na página desde que abriu). */
export function somBloqueado(): boolean {
  const c = contexto();
  return !!c && c.state !== 'running';
}

function bipe(c: AudioContext, inicio: number, freq: number, duracao: number, volume: number) {
  const osc = c.createOscillator();
  const ganho = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, inicio);
  ganho.gain.setValueAtTime(0.0001, inicio);
  ganho.gain.exponentialRampToValueAtTime(volume, inicio + 0.02);
  ganho.gain.exponentialRampToValueAtTime(0.0001, inicio + duracao);
  osc.connect(ganho).connect(c.destination);
  osc.start(inicio);
  osc.stop(inicio + duracao + 0.02);
}

/**
 * Toca o aviso: informativo = dois tons suaves; atenção = dois bipes; crítico = três bipes agudos, repetidos.
 * Devolve false se o navegador ainda bloqueia o som ou se a pessoa desligou.
 */
export function tocarAviso(gravidade: Gravidade): boolean {
  if (!somLigado()) return false;
  const c = contexto();
  if (!c) return false;
  if (c.state !== 'running') {
    // Ainda bloqueado: pede para liberar (vale a partir do próximo aviso).
    void c.resume();
    return false;
  }
  const t = c.currentTime + 0.01;
  if (gravidade === 'CRITICO') {
    for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) bipe(c, t + r * 0.9 + i * 0.18, 1046, 0.14, 0.35);
  } else if (gravidade === 'ATENCAO') {
    bipe(c, t, 784, 0.16, 0.28);
    bipe(c, t + 0.22, 988, 0.2, 0.28);
  } else {
    bipe(c, t, 659, 0.18, 0.18);
    bipe(c, t + 0.16, 880, 0.28, 0.18);
  }
  return true;
}
