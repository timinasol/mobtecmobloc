'use client';
import { useEffect } from 'react';
import { NotificacoesPush } from '@/components/cliente/notificacoes-push';
import { Cartao, Carregando, Tela, Vazio } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useGet } from '@/lib/cliente/hooks';
import { dataHora } from '@/lib/utils';

interface Notif { id: string; titulo: string; corpo: string; criadaEm: string; lidaEm: string | null }

export default function Notificacoes() {
  const { data, isLoading } = useGet<Notif[]>('/me/notificacoes');
  useEffect(() => {
    void apiCliente('/me/notificacoes/lidas', { body: {} }).catch(() => undefined);
  }, []);
  return (
    <Tela titulo="Notificações" voltar>
      <NotificacoesPush />
      {isLoading ? (
        <Carregando linhas={3} />
      ) : !data?.length ? (
        <Vazio titulo="Nenhuma notificação" texto="Avisos de pagamento, vencimento e da central aparecem aqui." />
      ) : (
        data.map((n) => (
          <Cartao key={n.id} destaque={!n.lidaEm ? 'amarelo' : undefined}>
            <p className="font-semibold text-brand-navy">
              {!n.lidaEm && <span className="sr-only">Nova: </span>}
              {n.titulo}
            </p>
            <p className="mt-0.5 text-sm text-muted">{n.corpo}</p>
            <p className="mt-1 text-xs text-muted">{dataHora(n.criadaEm)}</p>
          </Cartao>
        ))
      )}
    </Tela>
  );
}
