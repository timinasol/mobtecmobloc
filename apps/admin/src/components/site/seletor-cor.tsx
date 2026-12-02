'use client';
import Image from 'next/image';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { CORES, MOTO_ALTURA, MOTO_LARGURA, type CorMoto } from './dados';

/** Moto do hero com troca de cor (radiogroup acessível). */
export function SeletorCor() {
  const [cor, setCor] = useState<CorMoto>(CORES[0]!);

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full max-w-[340px] sm:max-w-[400px] lg:max-w-[440px]">
        {CORES.map((c, i) => (
          <Image
            key={c.id}
            src={c.imagem}
            alt={c.id === cor.id ? `Moto elétrica Mobloc na cor ${c.nome.toLowerCase()}` : ''}
            aria-hidden={c.id !== cor.id}
            width={MOTO_LARGURA}
            height={MOTO_ALTURA}
            priority={i === 0}
            sizes="(min-width: 1024px) 440px, (min-width: 640px) 400px, 340px"
            className={cn(
              'h-auto w-full drop-shadow-[0_24px_32px_rgba(0,0,0,0.45)] transition-opacity duration-300 motion-reduce:transition-none',
              i > 0 && 'absolute inset-0',
              c.id === cor.id ? 'opacity-100' : 'opacity-0',
            )}
          />
        ))}
        <span className="absolute right-0 top-[38%] flex h-20 w-20 rotate-[-8deg] flex-col items-center justify-center rounded-full bg-brand-green text-center text-brand-navy shadow-lg sm:h-24 sm:w-24">
          <span className="text-xl font-extrabold italic leading-none sm:text-2xl">100%</span>
          <span className="text-xs font-bold italic sm:text-sm">elétrica</span>
        </span>
      </div>

      <div role="radiogroup" aria-label="Cor da moto" className="mt-6 flex items-center gap-2 rounded-full bg-white/10 p-1.5 ring-1 ring-white/20">
        {CORES.map((c) => {
          const ativo = c.id === cor.id;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={ativo}
              aria-label={c.nome}
              onClick={() => setCor(c)}
              className={cn(
                'flex h-11 items-center gap-2 rounded-full px-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow',
                ativo ? 'bg-white pr-4 text-brand-navy' : 'text-white hover:bg-white/10',
              )}
            >
              <span className="h-7 w-7 rounded-full ring-2 ring-white/70" style={{ backgroundColor: c.hex }} />
              {ativo && <span>{c.nome}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
