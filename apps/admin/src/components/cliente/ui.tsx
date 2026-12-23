'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Página do webapp: título, apoio opcional e botão de voltar. Largura de celular, centralizada no computador. */
export function Tela({ titulo, sub, voltar, acoes, children, className }: { titulo?: ReactNode; sub?: ReactNode; voltar?: string | true; acoes?: ReactNode; children: ReactNode; className?: string }) {
  const router = useRouter();
  return (
    <main className={cn('mx-auto w-full max-w-xl px-4 pb-6 pt-4', className)}>
      {voltar && (
        <button
          type="button"
          onClick={() => (voltar === true ? router.back() : router.push(voltar))}
          className="-ml-2 mb-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden /> Voltar
        </button>
      )}
      {(titulo || acoes) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {titulo && <h1 className="text-2xl font-bold text-brand-navy">{titulo}</h1>}
            {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}
          </div>
          {acoes}
        </div>
      )}
      {children}
    </main>
  );
}

export function Cartao({ className, destaque, ...p }: HTMLAttributes<HTMLDivElement> & { destaque?: 'azul' | 'amarelo' | 'vermelho' }) {
  const borda = destaque ? { azul: 'border-2 border-brand-blue', amarelo: 'border-2 border-brand-yellow', vermelho: 'border-2 border-danger' }[destaque] : 'border border-border';
  return <div className={cn('mb-3 rounded-2xl bg-white p-4 shadow-sm', borda, className)} {...p} />;
}

const variantes = {
  primario: 'bg-brand-blue text-white hover:bg-brand-blue/90',
  secundario: 'bg-brand-yellow text-brand-navy hover:bg-brand-yellow/90',
  contorno: 'border border-border bg-white text-brand-navy hover:bg-bg',
  perigo: 'bg-danger text-white hover:bg-danger/90',
  texto: 'text-brand-blue hover:bg-blue-50',
} as const;
const botaoBase =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';

export const Botao = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variante?: keyof typeof variantes; carregando?: boolean }>(
  ({ variante = 'primario', carregando, className, children, disabled, type = 'button', ...p }, ref) => (
    <button ref={ref} type={type} disabled={disabled || carregando} aria-busy={carregando || undefined} className={cn(botaoBase, variantes[variante], className)} {...p}>
      {carregando && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
      {children}
    </button>
  ),
);
Botao.displayName = 'Botao';

export function BotaoLink({ href, variante = 'primario', className, children }: { href: string; variante?: keyof typeof variantes; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn(botaoBase, variantes[variante], className)}>
      {children}
    </Link>
  );
}

/** Campo com rótulo sempre visível; erro aparece no lugar da dica. */
export const Campo = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { rotulo: string; dica?: string; erro?: string }>(
  ({ rotulo, dica, erro, className, id, ...p }, ref) => {
    const campoId = id ?? `campo-${rotulo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    return (
      <div className="mb-3">
        <label htmlFor={campoId} className="mb-1 block text-sm font-semibold text-brand-navy">
          {rotulo}
        </label>
        <input
          ref={ref}
          id={campoId}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro || dica ? `${campoId}-ajuda` : undefined}
          className={cn(
            'h-12 w-full rounded-xl border bg-white px-4 text-base text-brand-navy outline-none placeholder:text-muted focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20',
            erro ? 'border-danger' : 'border-border',
            className,
          )}
          {...p}
        />
        {(erro || dica) && (
          <p id={`${campoId}-ajuda`} role={erro ? 'alert' : undefined} className={cn('mt-1 text-sm', erro ? 'text-danger' : 'text-muted')}>
            {erro ?? dica}
          </p>
        )}
      </div>
    );
  },
);
Campo.displayName = 'Campo';

const tons = {
  azul: 'bg-blue-50 text-brand-blue',
  verde: 'bg-green-50 text-success',
  amarelo: 'bg-yellow-50 text-yellow-800',
  vermelho: 'bg-red-50 text-danger',
  neutro: 'bg-slate-100 text-slate-700',
} as const;
export type TomSelo = keyof typeof tons;

export function Selo({ tom = 'azul', children }: { tom?: TomSelo; children: ReactNode }) {
  return <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold', tons[tom])}>{children}</span>;
}

export function Linha({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border py-2 text-sm last:border-0">
      <span className="text-muted">{rotulo}</span>
      <span className="text-right font-medium text-brand-navy">{valor}</span>
    </div>
  );
}

/** Item de menu (perfil, suporte) com seta, alvo de toque inteiro. */
export function ItemLink({ href, children, icone, perigo }: { href: string; children: ReactNode; icone?: ReactNode; perigo?: boolean }) {
  return (
    <Link href={href} className={cn('flex min-h-12 items-center gap-3 border-b border-border py-2 last:border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue', perigo ? 'text-danger' : 'text-brand-navy')}>
      {icone}
      <span className="flex-1 font-medium">{children}</span>
      <ChevronRight className="h-5 w-5 text-muted" aria-hidden />
    </Link>
  );
}

export function Barra({ pct, cor = '#FCC917', rotulo }: { pct: number; cor?: string; rotulo: string }) {
  const v = Math.max(0, Math.min(100, pct));
  return (
    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-border" role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)}>
      <div className="h-full rounded-full" style={{ width: `${v}%`, backgroundColor: cor }} />
    </div>
  );
}

/** Esqueleto enquanto carrega (mantém o formato da tela). */
export function Carregando({ linhas = 3 }: { linhas?: number }) {
  return (
    <div aria-busy="true" aria-label="Carregando" className="space-y-3">
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/80 motion-reduce:animate-none" />
      ))}
    </div>
  );
}

export function Vazio({ titulo, texto, acao }: { titulo: string; texto?: string; acao?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-white px-4 py-8 text-center">
      <p className="font-semibold text-brand-navy">{titulo}</p>
      {texto && <p className="mt-1 text-sm text-muted">{texto}</p>}
      {acao && <div className="mx-auto mt-4 max-w-xs">{acao}</div>}
    </div>
  );
}

/** Abas de dois ou três estados (Em aberto / Pagos). */
export function Abas<T extends string>({ valor, opcoes, onChange, rotulo }: { valor: T; opcoes: Array<[T, string]>; onChange: (v: T) => void; rotulo: string }) {
  return (
    <div role="tablist" aria-label={rotulo} className="mb-4 flex rounded-xl bg-white p-1 shadow-sm">
      {opcoes.map(([v, t]) => (
        <button
          key={v}
          role="tab"
          type="button"
          aria-selected={valor === v}
          onClick={() => onChange(v)}
          className={cn('min-h-11 flex-1 rounded-lg text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue', valor === v ? 'bg-brand-blue text-white' : 'text-brand-navy')}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

export function Aviso({ tom = 'vermelho', children }: { tom?: 'vermelho' | 'amarelo' | 'azul'; children: ReactNode }) {
  const c = { vermelho: 'border-danger/30 bg-red-50 text-danger', amarelo: 'border-yellow-300 bg-yellow-50 text-yellow-900', azul: 'border-brand-blue/30 bg-blue-50 text-brand-navy' }[tom];
  return (
    <div role={tom === 'vermelho' ? 'alert' : 'status'} className={cn('mb-3 rounded-xl border px-4 py-3 text-sm', c)}>
      {children}
    </div>
  );
}

/**
 * Confirmação de ação destrutiva: nomeia o que será feito e o verbo do botão é a própria ação.
 * `<dialog>` nativo prende o foco, fecha no Esc e devolve o foco ao botão que abriu.
 */
export function Confirmar({ aberto, titulo, texto, acao, onConfirmar, onCancelar, carregando }: {
  aberto: boolean;
  titulo: string;
  texto: ReactNode;
  acao: string;
  onConfirmar: () => void;
  onCancelar: () => void;
  carregando?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancelar();
      }}
      aria-labelledby="confirmar-titulo"
      className="w-[calc(100%-2rem)] max-w-sm rounded-2xl p-0 backdrop:bg-brand-navy/50"
    >
      <div className="p-5">
        <h2 id="confirmar-titulo" className="text-lg font-bold text-brand-navy">
          {titulo}
        </h2>
        <div className="mt-2 text-sm text-muted">{texto}</div>
        <div className="mt-5 space-y-2">
          <Botao variante="perigo" carregando={carregando} onClick={onConfirmar}>
            {acao}
          </Botao>
          <Botao variante="contorno" onClick={onCancelar} autoFocus>
            Cancelar
          </Botao>
        </div>
      </div>
    </dialog>
  );
}
