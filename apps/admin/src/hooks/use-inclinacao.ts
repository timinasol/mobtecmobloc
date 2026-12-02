'use client';
import { useEffect, useRef } from 'react';

interface Opcoes {
  /** Rotação máxima em graus. */
  max?: number;
}

/**
 * Inclinação 3D que segue o mouse. Escreve variáveis CSS direto no elemento
 * (--rx, --ry, --px, --py, --mx, --my) para não re-renderizar o React.
 * Ignora toque e respeita prefers-reduced-motion.
 */
export function useInclinacao<T extends HTMLElement>({ max = 10 }: Opcoes = {}) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    const mover = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.classList.add('is-interagindo');
        el.style.setProperty('--ry', `${(nx * max).toFixed(2)}deg`);
        el.style.setProperty('--rx', `${(-ny * max * 0.7).toFixed(2)}deg`);
        el.style.setProperty('--px', nx.toFixed(3));
        el.style.setProperty('--py', ny.toFixed(3));
        el.style.setProperty('--mx', `${((nx + 1) * 50).toFixed(1)}%`);
        el.style.setProperty('--my', `${((ny + 1) * 50).toFixed(1)}%`);
      });
    };
    const sair = () => {
      cancelAnimationFrame(frame);
      el.classList.remove('is-interagindo');
      for (const v of ['--ry', '--rx', '--px', '--py']) el.style.removeProperty(v);
    };

    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerleave', sair);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerleave', sair);
    };
  }, [max]);

  return ref;
}
