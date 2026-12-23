'use client';
import Link from 'next/link';
import { MessageCircle, MessagesSquare, Phone, Wrench } from 'lucide-react';
import { StatusCliente } from '@/components/cliente/status';
import { Cartao, Carregando, Tela, Vazio } from '@/components/cliente/ui';
import { useGet } from '@/lib/cliente/hooks';
import { rotulo } from '@/lib/rotulos';
import { dataHora } from '@/lib/utils';

interface Chamado { id: string; categoria: string; descricao: string; status: string; resposta: string | null; createdAt: string }

const atalho = 'flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-white p-4 text-center font-semibold text-brand-navy shadow-sm transition-colors duration-150 hover:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue';
const contato = 'inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-white px-4 font-semibold text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue';

export default function Suporte() {
  const chamados = useGet<Chamado[]>('/me/chamados');
  const { data: contatos } = useGet<{ whatsapp: string; telefone: string }>('/me/contatos');
  return (
    <Tela titulo="Suporte" sub="Estamos aqui para ajudar">
      <div className="mb-3 grid grid-cols-2 gap-3">
        <Link href="/app/suporte/novo" className={atalho}>
          <Wrench className="h-8 w-8 text-brand-blue" aria-hidden /> Problema na moto
        </Link>
        <Link href="/app/suporte/chat" className={atalho}>
          <MessagesSquare className="h-8 w-8 text-brand-blue" aria-hidden /> Chat com a central
        </Link>
      </div>
      {contatos && (
        <div className="mb-5 flex gap-3">
          {contatos.whatsapp && (
            <a href={`https://wa.me/${contatos.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className={contato}>
              <MessageCircle className="h-5 w-5 text-success" aria-hidden /> WhatsApp
            </a>
          )}
          {contatos.telefone && (
            <a href={`tel:${contatos.telefone.replace(/\D/g, '')}`} className={contato}>
              <Phone className="h-5 w-5 text-brand-blue" aria-hidden /> Ligar
            </a>
          )}
        </div>
      )}
      <h2 className="mb-2 text-sm font-semibold text-brand-navy">Meus chamados</h2>
      {chamados.isLoading ? (
        <Carregando linhas={2} />
      ) : !chamados.data?.length ? (
        <Vazio titulo="Nenhum chamado aberto" texto="Problema com a moto? Abra um chamado e a central responde por aqui." />
      ) : (
        chamados.data.map((c) => (
          <Cartao key={c.id}>
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-brand-navy">{rotulo(c.categoria)}</p>
              <StatusCliente valor={c.status} />
            </div>
            <p className="mt-1 text-sm text-muted">{c.descricao}</p>
            {c.resposta && (
              <p className="mt-2 rounded-lg bg-bg p-2 text-sm text-brand-navy">
                <span className="font-semibold">Central: </span>
                {c.resposta}
              </p>
            )}
            <p className="mt-1 text-xs text-muted">{dataHora(c.createdAt)}</p>
          </Cartao>
        ))
      )}
    </Tela>
  );
}
