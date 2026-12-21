'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardTitle, Input, PageHeader, Select } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { patch, post, useAcao, useGet } from '@/hooks/use-api';
import { useRealtime } from '@/lib/realtime';
import { cn, dataHora } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';
import { WhatsappConversas } from './whatsapp';

interface Chamado { id: string; categoria: string; descricao: string; status: string; slaAte: string; slaEstourado: boolean; resposta: string | null; createdAt: string; cliente: { id: string; nome: string; telefone: string | null }; moto: { nome: string; cor: string; chassi: string } | null; atendente: { nome: string } | null }
interface Conversa { cliente: { id: string; nome: string }; ultimaMensagem: { texto: string; criadaEm: string; deAtendente: boolean }; naoLidas: number }
interface Msg { id: string; texto: string; deAtendente: boolean; criadaEm: string; autor?: { nome: string } }

export default function AtendimentoPage() {
  const [aba, setAba] = useState<'chat' | 'whatsapp' | 'chamados'>('chat');
  return (
    <>
      <PageHeader titulo="Atendimento" descricao="Chat do app, WhatsApp da empresa e chamados de suporte, em tempo real" acoes={
        <div className="flex rounded-lg border border-border bg-white p-1" role="tablist" aria-label="Canal de atendimento">
          {(['chat', 'whatsapp', 'chamados'] as const).map((a) => (
            <button key={a} type="button" role="tab" aria-selected={aba === a} onClick={() => setAba(a)} className={cn('min-h-11 rounded-md px-4 text-sm transition-colors duration-150', aba === a ? 'bg-brand-blue text-white' : 'hover:bg-bg')}>
              {a === 'chat' ? 'Chat do app' : a === 'whatsapp' ? 'WhatsApp' : 'Chamados'}
            </button>
          ))}
        </div>
      } />
      {aba === 'chat' ? <Chat /> : aba === 'whatsapp' ? <WhatsappConversas /> : <Chamados />}
    </>
  );
}

function Chat() {
  const conversas = useGet<Conversa[]>('/atendimento/conversas');
  const respostas = useGet<Array<{ atalho: string; texto: string }>>('/atendimento/respostas-rapidas');
  const [clienteId, setClienteId] = useState<string | null>(null);
  const msgs = useGet<Msg[]>(clienteId ? `/atendimento/conversas/${clienteId}/mensagens` : null);
  const [texto, setTexto] = useState('');
  const fim = useRef<HTMLDivElement>(null);
  useRealtime<{ clienteId: string }>('chat:mensagem', useCallback((m) => {
    void conversas.refetch();
    if (m.clienteId === clienteId) void msgs.refetch();
  }, [clienteId, conversas, msgs]));
  useEffect(() => {
    fim.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs.data]);
  const enviar = useAcao(() => post(`/atendimento/conversas/${clienteId}/mensagens`, { texto }), { onSucesso: () => setTexto(''), invalidar: [[`/atendimento/conversas/${clienteId}/mensagens`]] });

  return (
    <div className="grid h-[70vh] gap-4 xl:grid-cols-[320px_1fr]">
      <Card className="overflow-y-auto p-0">
        {conversas.data?.length ? conversas.data.map((c) => (
          <button key={c.cliente.id} onClick={() => setClienteId(c.cliente.id)} className={cn('block w-full border-b border-border p-4 text-left hover:bg-bg', clienteId === c.cliente.id && 'bg-bg')}>
            <div className="flex justify-between"><span className="font-medium">{c.cliente.nome}</span>{c.naoLidas > 0 && <span className="rounded-full bg-brand-yellow px-2 text-xs font-bold">{c.naoLidas}</span>}</div>
            <p className="truncate text-xs text-muted">{c.ultimaMensagem.deAtendente ? 'Você: ' : ''}{c.ultimaMensagem.texto}</p>
          </button>
        )) : <p className="p-4 text-sm text-muted">Nenhuma conversa.</p>}
      </Card>
      <Card className="flex flex-col p-0">
        {clienteId ? (
          <>
            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {msgs.data?.map((m) => (
                <div key={m.id} className={cn('max-w-[70%] rounded-2xl px-4 py-2 text-sm', m.deAtendente ? 'ml-auto bg-brand-blue text-white' : 'bg-bg')}>
                  {m.texto}
                  <p className={cn('mt-1 text-[10px]', m.deAtendente ? 'text-white/70' : 'text-muted')}>{m.autor?.nome} · {dataHora(m.criadaEm)}</p>
                </div>
              ))}
              <div ref={fim} />
            </div>
            <form className="flex gap-2 border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) enviar.mutate(undefined); }}>
              <Select className="w-40" value="" onChange={(e) => setTexto(e.target.value)}><option value="">Respostas rápidas</option>{respostas.data?.map((r) => <option key={r.atalho} value={r.texto}>{r.atalho}</option>)}</Select>
              <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Digite sua mensagem" />
              <Button loading={enviar.isPending}><Send className="h-4 w-4" /></Button>
            </form>
          </>
        ) : <p className="m-auto text-sm text-muted">Selecione uma conversa.</p>}
      </Card>
    </div>
  );
}

function Chamados() {
  const [status, setStatus] = useState('ABERTO');
  const { data, isLoading } = useGet<{ data: Chamado[] }>('/atendimento/chamados', { status });
  const [sel, setSel] = useState<Chamado | null>(null);
  const [resposta, setResposta] = useState('');
  const atualizar = useAcao((body: { status?: string; resposta?: string }) => patch(`/atendimento/chamados/${sel!.id}`, body), { sucesso: 'Chamado atualizado (cliente notificado)', onSucesso: () => setSel(null) });
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="xl:col-span-2">
        <Select className="mb-4 max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)}>{['ABERTO', 'EM_ATENDIMENTO', 'RESOLVIDO', 'CANCELADO', ''].map((s) => <option key={s} value={s}>{s || 'Todos'}</option>)}</Select>
        <Tabela carregando={isLoading} linhas={data?.data} chave={(c) => c.id} onClick={setSel} colunas={[
          { titulo: 'Aberto em', render: (c) => dataHora(c.createdAt) },
          { titulo: 'Cliente', render: (c) => c.cliente.nome },
          { titulo: 'Categoria', render: (c) => rotulo(c.categoria) },
          { titulo: 'Status', render: (c) => <Status valor={c.status} /> },
          { titulo: 'SLA', render: (c) => <span className={c.slaEstourado ? 'font-semibold text-danger' : ''}>{dataHora(c.slaAte)}</span> },
        ]} />
      </div>
      <Card>
        {sel ? (
          <>
            <CardTitle>{rotulo(sel.categoria)} · {sel.cliente.nome}</CardTitle>
            <p className="text-sm">{sel.descricao}</p>
            <p className="mt-2 text-xs text-muted">{sel.cliente.telefone} · moto {sel.moto ? [sel.moto.nome, sel.moto.cor].filter(Boolean).join(" · ") || sel.moto.chassi : "—"}</p>
            <textarea className="mt-4 min-h-24 w-full rounded-lg border border-border p-2 text-sm" placeholder="Resposta ao cliente" value={resposta} onChange={(e) => setResposta(e.target.value)} />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => atualizar.mutate({ status: 'EM_ATENDIMENTO', resposta: resposta || undefined })}>Assumir</Button>
              <Button size="sm" onClick={() => atualizar.mutate({ status: 'RESOLVIDO', resposta: resposta || 'Chamado resolvido.' })}>Resolver</Button>
            </div>
          </>
        ) : <p className="text-sm text-muted">Selecione um chamado.</p>}
      </Card>
    </div>
  );
}
