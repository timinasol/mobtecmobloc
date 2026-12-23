import type { CSSProperties } from 'react';

/** Raio da marca (o mesmo da logo), em SVG próprio. */
export function Raio({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 64 40" aria-hidden className={className} style={style} fill="currentColor">
      <path d="M3.6 27.6 33.5 11.4c1.3-.7 2.9 0 3.2 1.5l1.6 6.9c.4 1.6 2 2.6 3.6 2.2l19.1-4.3c1.4-.3 2.2 1.5 1 2.3L32.3 38.9c-1.4.9-3.3.1-3.6-1.6l-1.2-6.1c-.3-1.6-1.8-2.6-3.4-2.4L4.3 31.7c-1.9.3-2.4-3.2-.7-4.1Z" />
    </svg>
  );
}

// Padrão de raios do manual: raios de tamanhos e opacidades diferentes sobre fundo escuro.
const RAIOS: Array<[string, string, number, number, number]> = [
  // left, top, largura (px), opacidade, rotação
  ['4%', '10%', 46, 0.1, -12],
  ['22%', '62%', 30, 0.07, 8],
  ['38%', '14%', 22, 0.06, -4],
  ['55%', '78%', 56, 0.08, -18],
  ['68%', '8%', 34, 0.1, 10],
  ['86%', '40%', 64, 0.07, -8],
  ['12%', '86%', 40, 0.06, 14],
  ['92%', '84%', 26, 0.09, 4],
  ['48%', '44%', 18, 0.05, -20],
  ['78%', '64%', 20, 0.06, 16],
];

export function PadraoRaios({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      {RAIOS.map(([left, top, w, op, rot]) => (
        <Raio key={`${left}${top}`} className="absolute text-white" style={{ left, top, width: w, opacity: op, transform: `rotate(${rot}deg)` }} />
      ))}
    </div>
  );
}

/** Selo "100% ELÉTRICO" do manual: verde elétrico com texto azul-noite. */
export function SeloEletrico({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full bg-brand-green px-3 py-1 text-xs font-bold uppercase tracking-wider text-brand-navy ${className}`}>
      <Raio className="h-3 w-5" /> 100% elétrico
    </span>
  );
}

/** Assinatura de segurança obrigatória nas peças da marca. */
export const ASSINATURA_SEGURANCA = 'Desacelere. Seu bem maior é a vida.';
