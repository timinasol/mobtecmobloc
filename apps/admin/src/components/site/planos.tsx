'use client';
import Link from 'next/link';
import { Check, Clock, MessageCircle, UserRound } from 'lucide-react';
import { useState } from 'react';
import { brl, cn } from '@/lib/utils';
import { CAUCAO, GARANTIA_HORA, PLANOS_HORA, PLANOS_PERIODO, linkWhatsApp, reais } from './dados';

type Modo = 'periodo' | 'hora';

export function Planos() {
  const [modo, setModo] = useState<Modo>('periodo');

  return (
    <div>
      <div role="tablist" aria-label="Tipo de locação" className="mx-auto flex w-fit rounded-full bg-white p-1 ring-1 ring-border">
        {(
          [
            ['periodo', 'Por dia, semana ou mês'],
            ['hora', 'Por hora'],
          ] as const
        ).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`aba-${id}`}
            aria-selected={modo === id}
            aria-controls={`painel-${id}`}
            onClick={() => setModo(id)}
            className={cn(
              'h-11 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue',
              modo === id ? 'bg-brand-blue text-white' : 'text-brand-navy hover:bg-bg',
            )}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {modo === 'periodo' ? (
        <div id="painel-periodo" role="tabpanel" aria-labelledby="aba-periodo" className="mt-10">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PLANOS_PERIODO.map((p) => (
              <article
                key={p.nome}
                className={cn(
                  'relative flex flex-col rounded-2xl bg-white p-6 ring-1',
                  p.destaque ? 'ring-2 ring-brand-blue' : 'ring-border',
                )}
              >
                {p.destaque && (
                  <span className="absolute -top-3 left-6 rounded-full bg-brand-yellow px-3 py-1 text-xs font-bold text-brand-navy">{p.destaque}</span>
                )}
                <h3 className="text-lg font-bold">{p.nome}</h3>
                <p className="mt-4 text-4xl font-extrabold tracking-tight">{reais(p.valor)}</p>
                <p className="text-sm text-muted">{p.periodo}</p>
                <p className="mt-4 rounded-lg bg-bg px-3 py-2 text-sm">
                  {p.porDia === p.valor ? 'Ideal para testar' : <>Sai <strong>~{reais(p.porDia)}</strong> por dia</>}
                </p>
                <Link
                  href="/app/cadastro"
                  className={cn(
                    'mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-center text-sm font-semibold leading-tight transition-colors',
                    p.destaque ? 'bg-brand-blue text-white hover:bg-brand-blue/90' : 'bg-brand-navy/5 text-brand-navy hover:bg-brand-navy/10',
                  )}
                >
                  <UserRound className="h-4 w-4 shrink-0" aria-hidden /> Alugar pela Área do cliente
                </Link>
                <a
                  href={linkWhatsApp(`Olá! Tenho dúvidas sobre o plano ${p.nome.toLowerCase()} (${brl(p.valor)}).`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex min-h-11 items-center justify-center gap-1 text-sm font-medium text-muted hover:text-brand-navy"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden /> Dúvidas? WhatsApp
                </a>
              </article>
            ))}
          </div>
          <div className="mt-6 flex flex-col gap-2 rounded-2xl bg-brand-navy/5 p-5 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>
              <strong>Caução de {reais(CAUCAO.valor)}</strong>, parcelável em {CAUCAO.parcelas}x de{' '}
              {reais(CAUCAO.valor / CAUCAO.parcelas)}. Devolvida no fim da locação, descontadas eventuais avarias.
            </p>
            <p className="font-semibold text-brand-blue">Sem CNH · Moto rastreada 24h</p>
          </div>
        </div>
      ) : (
        <div id="painel-hora" role="tabpanel" aria-labelledby="aba-hora" className="mt-10">
          <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-border">
            <ul className="divide-y divide-border">
              {PLANOS_HORA.map((p) => (
                <li key={p.nome} className="flex items-center justify-between gap-4 px-6 py-5">
                  <div className="flex items-center gap-4">
                    <span className="hidden h-10 w-10 items-center justify-center rounded-full bg-brand-blue/10 text-brand-blue sm:flex">
                      <Clock className="h-5 w-5" aria-hidden />
                    </span>
                    <div>
                      <p className="font-semibold">{p.nome}</p>
                      <p className="text-sm text-muted">{p.detalhe}</p>
                    </div>
                  </div>
                  <p className="text-2xl font-extrabold">{reais(p.valor)}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-6 flex flex-col gap-4 rounded-2xl bg-brand-navy/5 p-5 text-sm sm:flex-row sm:items-center sm:justify-between">
            <ul className="space-y-1">
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-success" aria-hidden /> Garantia: pré-autorização de ~{reais(GARANTIA_HORA)} no cartão</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-success" aria-hidden /> Só documento oficial com foto, sem CNH</li>
            </ul>
            <a
              href={linkWhatsApp('Olá! Quero alugar uma moto por hora.')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-blue px-5 font-semibold text-white hover:bg-brand-blue/90"
            >
              <MessageCircle className="h-4 w-4" aria-hidden /> Reservar por hora
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
