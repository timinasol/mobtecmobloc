'use client';
import { BatteryCharging, Disc3, Plug } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { useInclinacao } from '@/hooks/use-inclinacao';
import { cn } from '@/lib/utils';
import { CORES, MOTO_ALTURA, MOTO_LARGURA, type CorMoto } from './dados';

/** Cor da luz de estúdio atrás da moto (a branca e a preta ganham um azul da marca). */
const LUZ: Record<CorMoto['id'], string> = {
  azul: '#2F6BFF',
  vermelha: '#FF3B3B',
  preta: '#2E66A5',
  branca: '#7FB2FF',
};

/** Pontos de interesse, em % da imagem da moto. */
const PONTOS = [
  { id: 'painel', x: 40, y: 17, titulo: 'Painel com nível de bateria', icone: BatteryCharging },
  { id: 'freio', x: 31, y: 85, titulo: 'Freio a disco na dianteira', icone: Disc3 },
  { id: 'recarga', x: 76, y: 60, titulo: 'Recarga na tomada, como um celular', icone: Plug },
] as const;

type Vars = CSSProperties & Record<`--${string}`, string | number>;

/** Vitrine da moto: inclinação 3D, flutuação, reflexo de luz, pontos de interesse e troca de cor. */
export function Vitrine() {
  const [cor, setCor] = useState<CorMoto>(CORES[0]!);
  const [ponto, setPonto] = useState<string | null>(null);
  const ref = useInclinacao<HTMLDivElement>({ max: 9 });

  // Pré-carrega as outras cores depois da primeira pintura, para a troca ser instantânea.
  useEffect(() => {
    for (const c of CORES) new window.Image().src = c.imagem;
  }, []);

  return (
    <div className="flex flex-col items-center">
      <div ref={ref} className="vitrine relative w-full max-w-[300px] select-none sm:max-w-[340px] lg:max-w-[350px]">
        <div className="vitrine-palco relative">
          {/* Luz de estúdio na cor da moto */}
          <div aria-hidden className="absolute left-1/2 top-[45%] -z-10 aspect-square w-[110%] -translate-x-1/2 -translate-y-1/2">
            <div
              className="camada h-full w-full rounded-full opacity-50 blur-3xl transition-colors duration-300"
              style={{ backgroundColor: LUZ[cor.id], '--prof': -10 } as Vars}
            />
          </div>
          {/* Sombra no chão */}
          <div aria-hidden className="vitrine-chao absolute bottom-[1%] left-[8%] -z-10 h-[5%] w-[70%] rounded-[100%] bg-black blur-xl" />

          <div className="vitrine-flutua">
            <div className="camada relative" style={{ '--prof': 6 } as Vars}>
              {/* recorte já otimizado; precisa de URL estável para máscara e preload */}
              <img
                key={cor.id}
                src={cor.imagem}
                alt={`Moto elétrica Mobloc na cor ${cor.nome.toLowerCase()}`}
                width={MOTO_LARGURA}
                height={MOTO_ALTURA}
                draggable={false}
                className="moto-entra h-auto w-full drop-shadow-[0_30px_30px_rgba(0,0,0,0.45)]"
              />
              <div aria-hidden className="reflexo pointer-events-none absolute inset-0" style={{ '--mascara': `url(${cor.imagem})` } as Vars} />

              {PONTOS.map(({ id, x, y, titulo, icone: I }) => {
                const aberto = ponto === id;
                return (
                  <div key={id} className="absolute" style={{ left: `${x}%`, top: `${y}%` }}>
                    <button
                      type="button"
                      aria-label={titulo}
                      aria-expanded={aberto}
                      onClick={() => setPonto(aberto ? null : id)}
                      onMouseEnter={() => setPonto(id)}
                      onMouseLeave={() => setPonto(null)}
                      onFocus={() => setPonto(id)}
                      onBlur={() => setPonto(null)}
                      className="ponto-pulso relative flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-brand-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow"
                    >
                      <span className="relative z-10 h-4 w-4 rounded-full border-2 border-brand-navy bg-brand-yellow shadow-[0_0_0_4px_rgba(252,201,23,0.35)]" />
                    </button>
                    <div
                      role="tooltip"
                      className={cn(
                        'pointer-events-none absolute left-1/2 top-6 z-20 flex w-max max-w-[200px] -translate-x-1/2 items-center gap-2 rounded-xl bg-brand-navy/80 px-3 py-2 text-xs font-semibold text-white shadow-lg ring-1 ring-white/40 backdrop-blur-md transition duration-200',
                        aberto ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0',
                      )}
                    >
                      <I className="h-4 w-4 shrink-0 text-brand-yellow" aria-hidden /> {titulo}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selo */}
          <div className="camada absolute right-[-6%] top-[34%]" style={{ '--prof': 22 } as Vars}>
            <span className="flex h-20 w-20 rotate-[-8deg] flex-col items-center justify-center rounded-full bg-brand-green text-center text-brand-navy shadow-[0_10px_30px_rgba(61,220,79,0.45)] sm:h-24 sm:w-24">
              <span className="text-xl font-extrabold italic leading-none sm:text-2xl">100%</span>
              <span className="text-xs font-bold italic sm:text-sm">elétrica</span>
            </span>
          </div>

          {/* Cards de vidro com dados ao vivo */}
          <div
            className="camada absolute left-[-8%] top-[4%] w-44 rounded-2xl bg-white/10 p-3 text-white shadow-xl ring-1 ring-white/35 backdrop-blur-md sm:left-[-30%] sm:w-44"
            style={{ '--prof': 28 } as Vars}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-white/80 sm:text-xs">
              <span className="flex items-center gap-1.5"><BatteryCharging className="h-4 w-4 text-brand-yellow" aria-hidden /> Bateria</span>
              <span className="text-brand-green">Carregando</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/15 ring-1 ring-white/20">
              <div className="bateria-carga h-full w-full rounded-full bg-brand-yellow" />
            </div>
            <p className="mt-2 text-[11px] text-white/70">Na tomada, como um celular</p>
          </div>

          <div
            className="camada absolute bottom-[12%] right-[-8%] flex items-center gap-2 rounded-full bg-white/10 py-2 pl-2.5 pr-3.5 text-xs font-semibold text-white shadow-xl ring-1 ring-white/35 backdrop-blur-md sm:right-[-22%]"
            style={{ '--prof': 18 } as Vars}
          >
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-green opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-green" />
            </span>
            Rastreada 24h · online
          </div>
        </div>
      </div>

      <div role="radiogroup" aria-label="Cor da moto" className="mt-8 flex items-center gap-2 rounded-full bg-white/10 p-1.5 ring-1 ring-white/30 backdrop-blur-md">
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
                'flex h-11 items-center gap-2 rounded-full px-2 text-sm font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow',
                ativo ? 'bg-white pr-4 text-brand-navy' : 'text-white hover:bg-white/10',
              )}
            >
              <span
                className={cn('h-7 w-7 rounded-full ring-2 transition-transform duration-200', ativo ? 'scale-100 ring-brand-navy/20' : 'ring-white/70')}
                style={{ backgroundColor: c.hex }}
              />
              {ativo && <span>{c.nome}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
