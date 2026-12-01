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

export function Tabela<T>({ colunas, linhas, chave, carregando, onClick, vazio }: { colunas: Coluna<T>[]; linhas: T[] | undefined; chave: (l: T) => string; carregando?: boolean; onClick?: (l: T) => void; vazio?: string }) {
  if (carregando) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-brand-blue" /></div>;
  if (!linhas?.length) return <Vazio texto={vazio} />;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-white">
      <table className="w-full text-sm">
        <thead className="bg-bg text-left text-xs uppercase tracking-wide text-muted">
          <tr>{colunas.map((c) => <th key={c.titulo} className={cn('px-4 py-3 font-medium', c.className)}>{c.titulo}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={chave(l)} onClick={onClick ? () => onClick(l) : undefined} className={cn('border-t border-border', onClick && 'cursor-pointer hover:bg-bg/60')}>
              {colunas.map((c) => <td key={c.titulo} className={cn('px-4 py-3', c.className)}>{c.render(l)}</td>)}
            </tr>
          ))}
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
