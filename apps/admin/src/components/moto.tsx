'use client';
import { useId, useState } from 'react';
import { Bike, Search } from 'lucide-react';
import { corClara, hexDaCor } from '@mobloc/shared';
import { Input } from '@/components/ui/primitives';
import { useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { cn } from '@/lib/utils';

interface MotoBasica { nome?: string | null; modelo?: string | null; cor?: string | null; chassi?: string | null }

/** Moto desenhada na cor cadastrada: é assim que a equipe e o cliente acham a moto no pátio. */
export function MotoIcone({ cor, tamanho = 'md', className }: { cor: string | null | undefined; tamanho?: 'sm' | 'md' | 'lg'; className?: string }) {
  const hex = hexDaCor(cor);
  const clara = corClara(hex);
  const caixa = { sm: 'h-7 w-7', md: 'h-9 w-9', lg: 'h-14 w-14' }[tamanho];
  const icone = { sm: 'h-4 w-4', md: 'h-5 w-5', lg: 'h-8 w-8' }[tamanho];
  return (
    <span
      role="img"
      aria-label={`Moto ${cor || 'sem cor cadastrada'}`}
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full', caixa, className)}
      // Cor clara (branca, prata) ganha fundo escuro para aparecer no branco.
      style={{ backgroundColor: clara ? '#2B3A58' : `${hex}1F` }}
    >
      <Bike className={icone} style={{ color: hex }} aria-hidden />
    </span>
  );
}

/** Nome da moto com o ícone na cor; o chassi fica de apoio, em letra pequena. */
export function MotoNome({ moto, chassi = false, tamanho = 'sm' }: { moto: MotoBasica | null | undefined; chassi?: boolean; tamanho?: 'sm' | 'md' }) {
  if (!moto) return <>—</>;
  const titulo = moto.nome || moto.modelo || 'Moto';
  const apoio = [moto.cor, moto.nome && moto.modelo ? moto.modelo : null].filter(Boolean).join(' · ');
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <MotoIcone cor={moto.cor} tamanho={tamanho} />
      <span className="min-w-0">
        <span className="block truncate font-medium">{titulo}</span>
        {(apoio || (chassi && moto.chassi)) && (
          <span className="block truncate text-xs text-muted">
            {apoio}
            {chassi && moto.chassi && <>{apoio ? ' · ' : ''}<span className="font-mono">{moto.chassi}</span></>}
          </span>
        )}
      </span>
    </span>
  );
}

interface MotoOpcao { id: string; nome: string; modelo: string; cor: string; chassi: string; bateriaAtual: number | null }
const LIMITE = 12;

/** Escolha de moto por nome, cor ou modelo (o chassi também funciona, mas não é o caminho principal). */
export function SeletorMoto({ valor, onChange, ativo, status = 'DISPONIVEL', rotulo = 'Moto', excluir }: { valor: string; onChange: (id: string) => void; ativo: boolean; status?: string; rotulo?: string; excluir?: string }) {
  const [busca, setBusca] = useState('');
  const id = useId();
  const r = useGet<Paginado<MotoOpcao>>(ativo ? '/motos' : null, { status, busca, pageSize: LIMITE });
  const lista = (r.data?.data ?? []).filter((m) => m.id !== excluir);
  const total = r.data?.meta.total ?? 0;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{rotulo} <span className="text-danger" aria-hidden>*</span></legend>
      <label htmlFor={`${id}-busca`} className="sr-only">Buscar moto por nome, cor ou modelo</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input id={`${id}-busca`} type="search" placeholder="Buscar por nome, cor ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} className="h-11 pl-9" />
      </div>
      <div role="radiogroup" aria-label="Motos encontradas" className="grid max-h-72 gap-2 overflow-y-auto rounded-lg border border-border bg-white p-2 sm:grid-cols-2">
        {r.isLoading && <p className="p-2 text-sm text-muted">Buscando motos…</p>}
        {!r.isLoading && !lista.length && <p className="p-2 text-sm text-muted sm:col-span-2">{busca ? 'Nenhuma moto disponível com essa busca.' : 'Nenhuma moto disponível agora.'}</p>}
        {lista.map((m) => {
          const marcado = valor === m.id;
          return (
            <label
              key={m.id}
              className={cn('flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm', marcado ? 'border-brand-blue bg-blue-50' : 'border-border hover:bg-bg')}
            >
              <input type="radio" name={`${id}-moto`} checked={marcado} onChange={() => onChange(m.id)} className="sr-only" />
              <MotoIcone cor={m.cor} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{m.nome || m.modelo}</span>
                <span className="block truncate text-xs text-muted">{[m.cor || 'Cor não cadastrada', m.nome ? m.modelo : null, m.bateriaAtual !== null ? `${m.bateriaAtual}%` : null].filter(Boolean).join(' · ')}</span>
              </span>
            </label>
          );
        })}
      </div>
      {total > LIMITE && <p className="text-xs text-muted">Mostrando {LIMITE} de {total}. Digite o nome ou a cor para achar a moto.</p>}
    </fieldset>
  );
}
