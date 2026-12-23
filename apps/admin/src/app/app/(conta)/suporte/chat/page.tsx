'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { toast } from 'sonner';
import { Tela } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useGet, useTempoReal } from '@/lib/cliente/hooks';
import { cn, dataHora } from '@/lib/utils';

interface Msg { id: string; texto: string; deAtendente: boolean; criadaEm: string }

export default function Chat() {
  const { data, refetch, isLoading } = useGet<Msg[]>('/me/chat');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  useTempoReal('chat:mensagem', useCallback(() => void refetch(), [refetch]));

  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' });
  }, [data?.length]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    setEnviando(true);
    try {
      await apiCliente('/me/chat', { body: { texto: texto.trim() } });
      setTexto('');
      await refetch();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tela titulo="Chat com a central" voltar="/app/suporte" className="pb-28">
      <div role="log" aria-live="polite" aria-label="Mensagens" className="space-y-2">
        {!isLoading && !data?.length && <p className="py-8 text-center text-sm text-muted">Mande uma mensagem: a central responde por aqui.</p>}
        {data?.map((m) => (
          <div
            key={m.id}
            className={cn('max-w-[80%] rounded-2xl px-3 py-2', m.deAtendente ? 'mr-auto border border-border bg-white text-brand-navy' : 'ml-auto bg-brand-blue text-white')}
          >
            <p className="whitespace-pre-wrap break-words text-[15px]">{m.texto}</p>
            <p className={cn('mt-1 text-[11px]', m.deAtendente ? 'text-muted' : 'text-white/80')}>
              <span className="sr-only">{m.deAtendente ? 'Central, ' : 'Você, '}</span>
              {dataHora(m.criadaEm)}
            </p>
          </div>
        ))}
        <div ref={fim} />
      </div>
      <form onSubmit={enviar} className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-border bg-white px-4 py-3">
        <div className="mx-auto flex max-w-xl gap-2">
          <label htmlFor="msg" className="sr-only">
            Sua mensagem
          </label>
          <input
            id="msg"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Digite sua mensagem"
            autoComplete="off"
            className="h-12 min-w-0 flex-1 rounded-xl border border-border px-4 text-base outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20"
          />
          <button
            type="submit"
            disabled={enviando || !texto.trim()}
            aria-label="Enviar"
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-blue text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2"
          >
            <Send className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </form>
    </Tela>
  );
}
