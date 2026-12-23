'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronRight, MapPin, Search, Zap } from 'lucide-react';
import { MotoIcone } from '@/components/moto';
import { Carregando, Tela, Vazio } from '@/components/cliente/ui';
import { useGet } from '@/lib/cliente/hooks';
import type { MotoDisponivel } from '@/lib/cliente/tipos';
import { brl } from '@/lib/utils';

export default function Motos() {
  const [texto, setTexto] = useState('');
  const [busca, setBusca] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setBusca(texto.trim()), 300);
    return () => clearTimeout(t);
  }, [texto]);
  const { data, isLoading } = useGet<MotoDisponivel[]>('/me/motos-disponiveis', { busca: busca || undefined });

  return (
    <Tela titulo="Motos disponíveis" sub="Escolha, reserve e retire no ponto">
      <label htmlFor="busca-moto" className="mb-1 block text-sm font-semibold text-brand-navy">
        Buscar por nome, cor ou modelo
      </label>
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id="busca-moto"
          type="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ex.: azul"
          className="h-12 w-full rounded-xl border border-border bg-white pl-12 pr-4 text-base outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20"
        />
      </div>
      {isLoading ? (
        <Carregando />
      ) : !data?.length ? (
        <Vazio titulo={busca ? `Nenhuma moto com "${busca}"` : 'Nenhuma moto disponível agora'} texto={busca ? 'Tente outra cor ou outro nome.' : 'Volte mais tarde ou fale com a central.'} />
      ) : (
        <ul className="space-y-3">
          {data.map((m) => (
            <li key={m.id}>
              <Link href={`/app/motos/${m.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-white p-3 shadow-sm transition-colors duration-150 hover:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-bg">
                  {m.fotos[0]?.url ? (
                    // <img> simples: URL assinada do storage, muda a cada consulta
                    <img src={m.fotos[0].url} alt="" className="h-20 w-20 object-cover" />
                  ) : (
                    <MotoIcone cor={m.cor} tamanho="lg" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-brand-navy">{m.nome || `${m.marca} ${m.modelo}`}</p>
                  <p className="truncate text-sm text-muted">
                    {[m.cor, m.nome ? `${m.marca} ${m.modelo}` : null, m.ano].filter(Boolean).join(' · ')}
                    {m.autonomiaKm ? ` · ${m.autonomiaKm} km` : ''}
                  </p>
                  <p className="mt-0.5 flex items-center gap-3 text-sm text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Zap className="h-4 w-4" aria-hidden /> {m.bateriaAtual ?? '—'}%
                    </span>
                    {m.pontoRetirada && (
                      <span className="inline-flex min-w-0 items-center gap-1 truncate">
                        <MapPin className="h-4 w-4 shrink-0" aria-hidden /> {m.pontoRetirada.nome}
                      </span>
                    )}
                  </p>
                  {!!m.valorDiariaRefCentavos && <p className="mt-1 text-sm font-semibold text-brand-blue">a partir de {brl(m.valorDiariaRefCentavos)}/dia</p>}
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Tela>
  );
}
