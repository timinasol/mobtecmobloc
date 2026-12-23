'use client';
import { useEffect, useState } from 'react';
import { Bike } from 'lucide-react';
import { contagemRegressiva, duracaoCurta, hexDaCor, percentualRestante } from '@mobloc/shared';
import { dataHora } from '@/lib/utils';

const VERDE = '#2E9E5B';
const AMARELO = '#FCCA18';
const VERMELHO = '#D64545';

function useAgora(ms: number) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return agora;
}

/** Verde com folga, amarelo na metade final, vermelho perto do fim. */
const corRestante = (pct: number) => (pct <= 15 ? VERMELHO : pct <= 50 ? AMARELO : VERDE);

/**
 * Tempo da locação (ou da reserva) em tempo real: a barra começa cheia e esvazia até o fim do
 * período, com a moto na cor dela na ponta, contagem regressiva e o percentual que resta.
 */
export function TempoLocacao({ inicio, fim, corMoto, rotuloInicio = 'Início', rotuloFim = 'Devolução', avisoVencida = 'Renove para continuar rodando.' }: {
  inicio: string;
  fim: string;
  corMoto: string | null;
  rotuloInicio?: string;
  rotuloFim?: string;
  avisoVencida?: string;
}) {
  const agora = useAgora(1000);
  const ini = new Date(inicio).getTime();
  const fimMs = new Date(fim).getTime();
  const total = Math.max(1, fimMs - ini);
  const restante = fimMs - agora;
  const vencida = restante <= 0;
  const naoComecou = agora < ini;
  const pct = percentualRestante(ini, fimMs, agora);
  const cor = vencida ? VERMELHO : corRestante(pct);
  const pctLegivel = pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">{vencida ? 'Venceu há' : naoComecou ? 'Começa em' : 'Tempo restante'}</p>
          <p className="text-2xl font-bold tabular-nums" style={{ color: vencida ? VERMELHO : '#2A3A59' }} aria-hidden>
            {contagemRegressiva(vencida ? -restante : naoComecou ? ini - agora : restante)}
          </p>
        </div>
        <div className="text-right">
          {/* Amarelo não serve de texto sobre branco: o número fica navy e a cor vai na barra. */}
          <p className="text-2xl font-bold tabular-nums text-brand-navy" aria-hidden>{pctLegivel}%</p>
          <p className="text-xs text-muted">de {duracaoCurta(total)}</p>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label={vencida ? `Prazo vencido há ${duracaoCurta(-restante)}` : `Faltam ${duracaoCurta(restante)}, ${Math.round(pct)}% do prazo`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        className="mt-3"
      >
        <div className="relative h-7">
          <span className="absolute bottom-0 transition-[left] duration-1000 ease-linear motion-reduce:transition-none" style={{ left: `calc((100% - 26px) * ${pct / 100})` }}>
            <Bike className="h-[26px] w-[26px] -scale-x-100" style={{ color: hexDaCor(corMoto) }} aria-hidden />
          </span>
        </div>
        <div className="h-4 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none" style={{ width: `${pct}%`, backgroundColor: cor }} />
        </div>
      </div>

      <div className="mt-2 flex justify-between gap-3 text-sm">
        <div>
          <p className="text-xs text-muted">{rotuloInicio}</p>
          <p className="font-semibold text-brand-navy">{dataHora(inicio)}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted">{rotuloFim}</p>
          <p className="font-semibold text-brand-navy">{dataHora(fim)}</p>
        </div>
      </div>
      {vencida && <p className="mt-2 text-sm text-danger">{avisoVencida}</p>}
    </div>
  );
}
