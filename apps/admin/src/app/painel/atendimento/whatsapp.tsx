'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, MessageCircle, Search, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { useRealtime } from '@/lib/realtime';
import { cn, dataHora, telefoneLegivel } from '@/lib/utils';

interface Conversa {
  telefone: string;
  nome: string | null;
  cliente: { id: string; nome: string } | null;
  ultimaMensagem: { texto: string; deMim: boolean; enviadaEm: string };
  naoLidas: number;
}
interface Mensagem { id: string; texto: string; deMim: boolean; enviadaEm: string; autor?: { nome: string } | null }
interface Situacao { estado: 'conectado' | 'conectando' | 'desconectado' | 'sem_instancia' | 'sem_integracao'; tempoReal: boolean }

const hora = (d: string) => {
  const x = new Date(d);
  return x.toDateString() === new Date().toDateString() ? x.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : dataHora(d);
};

/** Conversas do WhatsApp da empresa (Atendimento → WhatsApp): chegam em tempo real e a equipe responde por aqui. */
export function WhatsappConversas() {
  const [busca, setBusca] = useState('');
  const [telefone, setTelefone] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const conversas = useGet<Conversa[]>('/whatsapp/conversas', busca.trim() ? { busca: busca.trim() } : undefined);
  const msgs = useGet<Mensagem[]>(telefone ? `/whatsapp/conversas/${telefone}/mensagens` : null);
  const conexao = useGet<Situacao>('/whatsapp/situacao');
  const fim = useRef<HTMLDivElement>(null);

  const { refetch: recarregarConversas } = conversas;
  const { refetch: recarregarMsgs } = msgs;
  useRealtime<{ telefone: string }>('whatsapp:mensagem', useCallback((m) => {
    void recarregarConversas();
    if (m.telefone === telefone) void recarregarMsgs();
  }, [telefone, recarregarConversas, recarregarMsgs]));
  const { refetch: recarregarConexao } = conexao;
  useRealtime('whatsapp:conexao', useCallback(() => void recarregarConexao(), [recarregarConexao]));
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' });
  }, [msgs.data]);

  const enviar = useAcao(() => post(`/whatsapp/conversas/${telefone}/mensagens`, { texto: texto.trim() }), {
    invalidar: [[`/whatsapp/conversas/${telefone}/mensagens`], ['/whatsapp/conversas']],
    onSucesso: () => setTexto(''),
  });
  const atual = conversas.data?.find((c) => c.telefone === telefone);
  const nomeDe = (c: Conversa) => c.cliente?.nome ?? c.nome ?? telefoneLegivel(c.telefone);
  const c = conexao.data;

  return (
    <div className="space-y-3">
      {c && c.estado !== 'conectado' && (
        <p role="status" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">
          {c.estado === 'sem_integracao' ? 'O WhatsApp da empresa ainda não está ativo.' : 'O número de WhatsApp está desconectado: as mensagens não chegam nem saem.'}{' '}
          Um administrador conecta em <Link className="font-medium underline" href="/painel/configuracoes">Configurações → Integrações → WhatsApp</Link>.
        </p>
      )}
      {c?.estado === 'conectado' && !c.tempoReal && (
        <p role="status" className="rounded-lg bg-brand-yellow/15 px-3 py-2 text-sm text-brand-navy">
          As mensagens novas não estão chegando ao painel: falta o endereço da API para a Evolution (WHATSAPP_WEBHOOK_BASE_URL). Rode a atualização da VPS.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:h-[70vh] lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card className={cn('flex min-h-[60vh] min-w-0 flex-col p-0 lg:min-h-0', telefone && 'hidden lg:flex')}>
          <div className="border-b border-border p-3">
            <label htmlFor="busca-wpp" className="sr-only">Buscar conversa</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input id="busca-wpp" className="h-11 pl-9" placeholder="Buscar por nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {conversas.isLoading ? (
              <p className="p-4 text-sm text-muted">Carregando conversas…</p>
            ) : conversas.data?.length ? (
              conversas.data.map((cv) => (
                <button
                  key={cv.telefone}
                  type="button"
                  onClick={() => setTelefone(cv.telefone)}
                  aria-current={telefone === cv.telefone ? 'true' : undefined}
                  className={cn('block min-h-11 w-full border-b border-border px-4 py-3 text-left transition-colors duration-150 hover:bg-bg', telefone === cv.telefone && 'bg-bg')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{nomeDe(cv)}</span>
                    <span className="shrink-0 text-xs text-muted">{hora(cv.ultimaMensagem.enviadaEm)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p className="truncate text-sm text-muted">{cv.ultimaMensagem.deMim ? 'Você: ' : ''}{cv.ultimaMensagem.texto}</p>
                    {cv.naoLidas > 0 && (
                      <span className="shrink-0 rounded-full bg-brand-blue px-2 text-xs font-semibold text-white" aria-label={`${cv.naoLidas} não lidas`}>{cv.naoLidas}</span>
                    )}
                  </div>
                  {cv.cliente && cv.nome && cv.nome !== cv.cliente.nome && <p className="truncate text-xs text-muted">No WhatsApp: {cv.nome}</p>}
                </button>
              ))
            ) : (
              <div className="p-6 text-sm text-muted">
                <MessageCircle className="mb-2 h-5 w-5" aria-hidden />
                {busca.trim() ? 'Nenhuma conversa com esse nome ou telefone.' : 'Nenhuma mensagem ainda. Quando um cliente escrever para o WhatsApp da empresa, a conversa aparece aqui na hora.'}
              </div>
            )}
          </div>
        </Card>

        <Card className={cn('flex h-[calc(100dvh-9rem)] min-h-[420px] min-w-0 flex-col p-0 lg:h-auto lg:min-h-0', !telefone && 'hidden lg:flex')}>
          {telefone ? (
            <>
              <div className="flex items-center gap-2 border-b border-border p-3">
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Voltar para as conversas" onClick={() => setTelefone(null)}>
                  <ArrowLeft className="h-5 w-5" />
                </Button>
                <div className="min-w-0">
                  <p className="truncate font-semibold">{atual ? nomeDe(atual) : telefoneLegivel(telefone)}</p>
                  <p className="text-xs text-muted">
                    {telefoneLegivel(telefone)}
                    {atual?.cliente && <> · <Link className="underline" href={`/painel/clientes/${atual.cliente.id}`}>ver cliente</Link></>}
                  </p>
                </div>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto bg-bg/50 p-4" aria-live="polite">
                {msgs.isLoading && <p className="text-sm text-muted">Carregando…</p>}
                {msgs.data?.map((m) => (
                  <div key={m.id} className={cn('w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm sm:max-w-[70%]', m.deMim ? 'ml-auto bg-brand-blue text-white' : 'bg-white shadow-sm')}>
                    {m.texto}
                    <p className={cn('mt-1 text-[11px]', m.deMim ? 'text-white/80' : 'text-muted')}>
                      {m.deMim ? (m.autor?.nome ? `${m.autor.nome} · ` : 'Sistema ou celular · ') : ''}{hora(m.enviadaEm)}
                    </p>
                  </div>
                ))}
                <div ref={fim} />
              </div>
              <form
                className="flex gap-2 border-t border-border p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (texto.trim()) enviar.mutate(undefined);
                }}
              >
                <label htmlFor="resposta-wpp" className="sr-only">Mensagem</label>
                <Input id="resposta-wpp" className="h-11" value={texto} maxLength={4000} onChange={(e) => setTexto(e.target.value)} placeholder="Responder pelo WhatsApp da empresa" autoComplete="off" />
                <Button type="submit" size="lg" loading={enviar.isPending} disabled={!texto.trim()} aria-label="Enviar">
                  <Send className="h-4 w-4" aria-hidden />
                </Button>
              </form>
            </>
          ) : (
            <p className="m-auto p-6 text-sm text-muted">Escolha uma conversa para ler e responder.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
