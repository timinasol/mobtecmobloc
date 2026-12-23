'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

export interface AssinaturaPadRef {
  limpar: () => void;
  vazia: () => boolean;
  /** PNG da assinatura como data URI (fundo branco). */
  exportar: () => string;
}

/** Quadro de assinatura com o dedo (ou mouse). O canvas acompanha a largura e a densidade de pixels da tela. */
export const AssinaturaPad = forwardRef<AssinaturaPadRef, { altura?: number; onMudar?: (vazia: boolean) => void }>(function AssinaturaPad({ altura = 240, onMudar }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [vazia, setVazia] = useState(true);

  useEffect(() => {
    onMudar?.(vazia);
  }, [vazia, onMudar]);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const preparar = () => {
      const dpr = window.devicePixelRatio || 1;
      const { width } = c.getBoundingClientRect();
      c.width = Math.round(width * dpr);
      c.height = Math.round(altura * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, altura);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#2A3A59';
      setVazia(true);
    };
    preparar();
    let desenhando = false;
    const pos = (e: PointerEvent): [number, number] => {
      const r = c.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const down = (e: PointerEvent) => {
      desenhando = true;
      c.setPointerCapture(e.pointerId);
      const [x, y] = pos(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.1, y + 0.1);
      ctx.stroke();
      setVazia(false);
    };
    const move = (e: PointerEvent) => {
      if (!desenhando) return;
      const [x, y] = pos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
    };
    const up = () => {
      desenhando = false;
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    // Girar o celular muda a largura: o quadro recomeça em branco no novo tamanho.
    const obs = new ResizeObserver(preparar);
    obs.observe(c);
    return () => {
      obs.disconnect();
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
    };
  }, [altura]);

  useImperativeHandle(
    ref,
    () => ({
      limpar: () => {
        const c = canvas.current;
        const ctx = c?.getContext('2d');
        if (!c || !ctx) return;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.restore();
        setVazia(true);
      },
      vazia: () => vazia,
      exportar: () => canvas.current?.toDataURL('image/png') ?? '',
    }),
    [vazia],
  );

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label="Quadro de assinatura. Desenhe sua assinatura com o dedo."
      style={{ height: altura }}
      className="w-full touch-none rounded-xl border-2 border-dashed border-border bg-white"
    />
  );
});
