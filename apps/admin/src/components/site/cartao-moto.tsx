'use client';
import { useInclinacao } from '@/hooks/use-inclinacao';
import { MOTO_ALTURA, MOTO_LARGURA, type CorMoto } from './dados';

/** Card da galeria: inclina com o mouse e um brilho segue o cursor. */
export function CartaoMoto({ cor }: { cor: CorMoto }) {
  const ref = useInclinacao<HTMLDivElement>({ max: 8 });
  return (
    <div ref={ref} className="vitrine group h-full">
      <div className="vitrine-palco relative flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-border transition-shadow duration-300 group-hover:shadow-xl">
        <div className="relative flex flex-1 items-end justify-center bg-gradient-to-b from-white to-bg px-4 pt-6">
          {/* recorte já otimizado */}
          <img
            src={cor.imagem}
            alt={`Moto elétrica ${cor.nome.toLowerCase()}`}
            width={MOTO_LARGURA}
            height={MOTO_ALTURA}
            loading="lazy"
            draggable={false}
            className="camada h-auto w-full max-w-[220px] drop-shadow-[0_16px_20px_rgba(0,0,0,0.18)] transition-transform duration-300 group-hover:-translate-y-2"
            style={{ '--prof': 6 } as React.CSSProperties}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
            style={{ background: 'radial-gradient(circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.7), transparent 45%)' }}
          />
        </div>
        <div className="flex items-center gap-3 border-t border-border px-4 py-3">
          <span className="h-5 w-5 rounded-full ring-1 ring-border" style={{ backgroundColor: cor.hex }} aria-hidden />
          <span className="font-semibold">{cor.nome}</span>
        </div>
      </div>
    </div>
  );
}
