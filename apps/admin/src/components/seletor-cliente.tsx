'use client';
import Link from 'next/link';
import { useId, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { Input } from '@/components/ui/primitives';
import { Status } from '@/components/status';
import { useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { cn } from '@/lib/utils';

interface ClienteOpcao { id: string; nome: string; cpf: string | null; clienteProfile: { statusKyc: string; listaRestritiva: boolean } | null }

const LIMITE = 8;

function bloqueio(c: ClienteOpcao): string | null {
  if (c.clienteProfile?.listaRestritiva) return 'Na lista restritiva';
  if (c.clienteProfile?.statusKyc !== 'APROVADO') return 'Cadastro ainda não aprovado';
  return null;
}

/**
 * Escolha de cliente para locação/reserva. Mostra todos os clientes encontrados;
 * quem não tem KYC aprovado (ou está na lista restritiva) aparece bloqueado, com atalho para a ficha.
 */
export function SeletorCliente({ valor, onChange, ativo }: { valor: string; onChange: (id: string) => void; ativo: boolean }) {
  const [busca, setBusca] = useState('');
  const id = useId();
  const r = useGet<Paginado<ClienteOpcao>>(ativo ? '/clientes' : null, { busca, pageSize: LIMITE });
  const lista = r.data?.data ?? [];
  const total = r.data?.meta.total ?? 0;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Cliente <span className="text-danger" aria-hidden>*</span></legend>
      <label htmlFor={`${id}-busca`} className="sr-only">Buscar cliente por nome, CPF, telefone ou e-mail</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input id={`${id}-busca`} type="search" placeholder="Buscar por nome, CPF, telefone ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} className="h-11 pl-9" />
      </div>
      <div role="radiogroup" aria-label="Clientes encontrados" className="divide-y divide-border rounded-lg border border-border bg-white">
        {r.isLoading && <p className="p-3 text-sm text-muted">Buscando clientes…</p>}
        {!r.isLoading && !lista.length && (
          <p className="p-3 text-sm text-muted">
            Nenhum cliente encontrado. <Link href="/painel/clientes/novo" className="font-medium text-brand-blue hover:underline">Cadastrar cliente</Link>
          </p>
        )}
        {lista.map((c) => {
          const motivo = bloqueio(c);
          const marcado = valor === c.id;
          return (
            <div key={c.id} className={cn('flex min-h-11 items-center gap-3 px-3 py-2', marcado && 'bg-blue-50')}>
              <input
                type="radio"
                id={`${id}-${c.id}`}
                name={`${id}-cliente`}
                checked={marcado}
                disabled={!!motivo}
                onChange={() => onChange(c.id)}
                className="h-5 w-5 shrink-0 accent-brand-blue disabled:opacity-40"
              />
              <label htmlFor={`${id}-${c.id}`} className={cn('flex min-w-0 flex-1 flex-col text-sm', motivo ? 'cursor-not-allowed text-muted' : 'cursor-pointer')}>
                <span className="truncate font-medium">{c.nome}</span>
                <span className="text-xs text-muted">{c.cpf ?? 'Sem CPF'}{motivo && <> · {motivo}</>}</span>
              </label>
              {motivo ? (
                <Link href={`/painel/clientes/${c.id}`} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-medium text-brand-blue hover:underline">
                  Abrir ficha <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </Link>
              ) : (
                <Status valor={c.clienteProfile?.statusKyc} />
              )}
            </div>
          );
        })}
      </div>
      {total > LIMITE && <p className="text-xs text-muted">Mostrando {LIMITE} de {total}. Digite mais do nome ou o CPF para achar o cliente.</p>}
    </fieldset>
  );
}
