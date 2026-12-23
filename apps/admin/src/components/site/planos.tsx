import Link from 'next/link';
import { MessageCircle, UserRound } from 'lucide-react';
import { brl, cn } from '@/lib/utils';
import { CAUCAO, PLANOS_PERIODO, linkWhatsApp, reais } from './dados';

export function Planos() {
  return (
    <div>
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
              <span className="absolute -top-3 left-6 rounded-full bg-brand-yellow px-3 py-1 text-xs font-bold text-brand-navy">
                {p.destaque}
              </span>
            )}
            <h3 className="text-lg font-bold">{p.nome}</h3>
            <p className="mt-4 text-4xl font-extrabold tracking-tight">{reais(p.valor)}</p>
            <p className="text-sm text-muted">{p.periodo}</p>
            <p className="mt-4 rounded-lg bg-bg px-3 py-2 text-sm">
              {p.porDia === p.valor ? (
                'Ideal para testar'
              ) : (
                <>
                  Sai <strong>~{reais(p.porDia)}</strong> por dia
                </>
              )}
            </p>
            <Link
              href="/app/cadastro"
              className={cn(
                'mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-center text-sm font-semibold leading-tight transition-colors',
                p.destaque
                  ? 'bg-brand-blue text-white hover:bg-brand-blue/90'
                  : 'bg-brand-navy/5 text-brand-navy hover:bg-brand-navy/10',
              )}
            >
              <UserRound className="h-4 w-4 shrink-0" aria-hidden /> Alugar pela Área do cliente
            </Link>
            <a
              href={linkWhatsApp(
                `Olá! Tenho dúvidas sobre o plano ${p.nome.toLowerCase()} (${brl(p.valor)}).`,
              )}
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
          {reais(CAUCAO.valor / CAUCAO.parcelas)}. Devolvida no fim da locação, descontadas
          eventuais avarias.
        </p>
        <p className="font-semibold text-brand-blue">Sem CNH · Moto rastreada 24h</p>
      </div>
    </div>
  );
}
