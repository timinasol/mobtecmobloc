import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Vazio } from './primitives';

export interface Coluna<T> {
  titulo: string;
  render: (linha: T) => ReactNode;
  className?: string;
}

export interface SelecaoTabela {
  /** ids marcados */
  marcados: Set<string>;
  alterar: (marcados: Set<string>) => void;
  /** Rótulo da linha para leitores de tela ("Selecionar <rótulo>"). */
  rotulo: (id: string) => string;
}

export function Tabela<T>({ colunas, linhas, chave, carregando, onClick, vazio, selecao }: { colunas: Coluna<T>[]; linhas: T[] | undefined; chave: (l: T) => string; carregando?: boolean; onClick?: (l: T) => void; vazio?: string; selecao?: SelecaoTabela }) {
  if (carregando) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-brand-blue" /></div>;
  if (!linhas?.length) return <Vazio texto={vazio} />;
  const ids = linhas.map(chave);
  const todos = !!selecao && ids.every((id) => selecao.marcados.has(id));
  const alguns = !!selecao && !todos && ids.some((id) => selecao.marcados.has(id));
  const marcarTodos = () => {
    if (!selecao) return;
    const novo = new Set(selecao.marcados);
    ids.forEach((id) => (todos ? novo.delete(id) : novo.add(id)));
    selecao.alterar(novo);
  };
  const marcar = (id: string) => {
    if (!selecao) return;
    const novo = new Set(selecao.marcados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    selecao.alterar(novo);
  };
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-white">
      <table className="w-full text-sm">
        <thead className="bg-bg text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            {selecao && (
              <th className="w-12 px-2 py-1">
                <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
                  <input type="checkbox" className="h-5 w-5 accent-brand-blue" checked={todos} ref={(el) => { if (el) el.indeterminate = alguns; }} onChange={marcarTodos} aria-label="Selecionar todos desta página" />
                </label>
              </th>
            )}
            {colunas.map((c) => <th key={c.titulo} className={cn('px-4 py-3 font-medium', c.className)}>{c.titulo}</th>)}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => {
            const id = chave(l);
            const marcado = !!selecao?.marcados.has(id);
            return (
              <tr key={id} onClick={onClick ? () => onClick(l) : undefined} className={cn('border-t border-border', onClick && 'cursor-pointer hover:bg-bg/60', marcado && 'bg-blue-50/60')}>
                {selecao && (
                  <td className="w-12 px-2 py-1" onClick={(e) => e.stopPropagation()}>
                    <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
                      <input type="checkbox" className="h-5 w-5 accent-brand-blue" checked={marcado} onChange={() => marcar(id)} aria-label={`Selecionar ${selecao.rotulo(id)}`} />
                    </label>
                  </td>
                )}
                {colunas.map((c) => <td key={c.titulo} className={cn('px-4 py-3', c.className)}>{c.render(l)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Paginacao({ meta, onPage }: { meta?: { page: number; totalPages: number; total: number }; onPage: (p: number) => void }) {
  if (!meta || meta.totalPages <= 1) return meta ? <p className="mt-3 text-xs text-muted">{meta.total} registro(s)</p> : null;
  return (
    <div className="mt-3 flex items-center justify-between text-xs text-muted">
      <span>{meta.total} registro(s) • página {meta.page} de {meta.totalPages}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>Anterior</Button>
        <Button size="sm" variant="outline" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>Próxima</Button>
      </div>
    </div>
  );
}
