'use client';
import { useEffect, useId, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Dialog({ aberto, onFechar, titulo, children, largura = 'max-w-lg' }: { aberto: boolean; onFechar: () => void; titulo: string; children: ReactNode; largura?: string }) {
  const tituloId = useId();
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [aberto, onFechar]);
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-brand-navy/40 p-4 pt-[8vh]" onMouseDown={onFechar}>
      <div role="dialog" aria-modal aria-labelledby={tituloId} className={cn('w-full rounded-xl bg-white p-6 shadow-xl', largura)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 id={tituloId} className="text-lg font-semibold">{titulo}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="-mr-2 flex h-11 w-11 items-center justify-center rounded hover:bg-bg"><X className="h-5 w-5" aria-hidden /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
