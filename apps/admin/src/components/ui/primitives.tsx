import { forwardRef, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-xl border border-border bg-white p-5 shadow-sm', className)} {...p} />;
}

export function CardTitle({ className, ...p }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('mb-3 text-sm font-semibold uppercase tracking-wide text-muted', className)} {...p} />;
}

const tons = {
  neutro: 'bg-slate-100 text-slate-700',
  azul: 'bg-blue-50 text-brand-blue',
  verde: 'bg-green-50 text-success',
  amarelo: 'bg-yellow-50 text-yellow-700',
  vermelho: 'bg-red-50 text-danger',
} as const;
export type Tom = keyof typeof tons;

export function Badge({ tom = 'neutro', className, ...p }: HTMLAttributes<HTMLSpanElement> & { tom?: Tom }) {
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium', tons[tom], className)} {...p} />;
}

const base = 'w-full rounded-lg border border-border bg-white px-3 text-sm outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20 disabled:bg-bg';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(base, 'h-10', className)} {...p} />);
Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => <select ref={ref} className={cn(base, 'h-10', className)} {...p} />);
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(base, 'min-h-[84px] py-2', className)} {...p} />);
Textarea.displayName = 'Textarea';

/** Campo com rótulo. `erro` substitui a dica no mesmo lugar; `obrigatorio` mostra o asterisco. */
export function Field({ label, children, dica, erro, obrigatorio, className }: { label: string; children: ReactNode; dica?: string; erro?: string; obrigatorio?: boolean; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1 text-sm', className)}>
      <span className="font-medium">
        {label}
        {obrigatorio && <span className="text-danger" aria-hidden> *</span>}
      </span>
      {children}
      {erro ? <span role="alert" className="text-xs text-danger">{erro}</span> : dica && <span className="text-xs text-muted">{dica}</span>}
    </label>
  );
}

export function PageHeader({ titulo, descricao, acoes }: { titulo: string; descricao?: string; acoes?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-muted">{descricao}</p>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

export function Vazio({ texto = 'Nada por aqui ainda.' }: { texto?: string }) {
  return <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">{texto}</div>;
}

export function Kpi({ titulo, valor, detalhe, tom }: { titulo: string; valor: ReactNode; detalhe?: ReactNode; tom?: 'amarelo' | 'vermelho' | 'verde' }) {
  return (
    <Card className={cn(tom === 'amarelo' && 'border-l-4 border-l-brand-yellow', tom === 'vermelho' && 'border-l-4 border-l-danger', tom === 'verde' && 'border-l-4 border-l-success')}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{titulo}</p>
      <p className="mt-2 text-2xl font-semibold">{valor}</p>
      {detalhe && <p className="mt-1 text-xs text-muted">{detalhe}</p>}
    </Card>
  );
}

export function Info({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{rotulo}</dt>
      <dd className="break-words text-sm font-medium">{children ?? '—'}</dd>
    </div>
  );
}
