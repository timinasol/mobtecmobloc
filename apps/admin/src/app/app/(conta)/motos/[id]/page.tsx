'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { rotuloDuracaoPlano } from '@mobloc/shared';
import { MotoIcone } from '@/components/moto';
import { LocalRetirada } from '@/components/cliente/local-retirada';
import { Botao, Cartao, Carregando, Linha, Tela, Vazio } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useAcao, useGet } from '@/lib/cliente/hooks';
import type { MotoDisponivel, Plano } from '@/lib/cliente/tipos';
import { brl, cn } from '@/lib/utils';

export default function MotoDetalhe() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const motos = useGet<MotoDisponivel[]>('/me/motos-disponiveis');
  const { data: planos } = useGet<Plano[]>('/planos');
  const moto = motos.data?.find((m) => m.id === id);
  const [planoId, setPlanoId] = useState<string | null>(null);
  const plano = planos?.find((p) => p.id === planoId);

  const reservar = useAcao(() => apiCliente<{ pagamento: { id: string } }>('/me/reservas', { body: { motoId: id, planoId } }), {
    onSucesso: (r) => {
      toast.success('Moto reservada! Pague em até 30 minutos para confirmar.');
      router.replace(`/app/pagamentos/${r.pagamento.id}`);
    },
  });

  if (motos.isLoading) {
    return (
      <Tela voltar="/app/motos">
        <Carregando />
      </Tela>
    );
  }
  if (!moto) {
    return (
      <Tela voltar="/app/motos" titulo="Moto indisponível">
        <Vazio titulo="Esta moto acabou de ser reservada" texto="Escolha outra na lista." />
      </Tela>
    );
  }

  return (
    <Tela voltar="/app/motos">
      <div className="mb-4 flex items-center gap-3">
        <MotoIcone cor={moto.cor} tamanho="lg" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold text-brand-navy">{moto.nome || `${moto.marca} ${moto.modelo}`}</h1>
          <p className="truncate text-sm text-muted">{[moto.cor, moto.nome ? `${moto.marca} ${moto.modelo}` : null, moto.ano].filter(Boolean).join(' · ')}</p>
        </div>
      </div>

      <Cartao>
        <Linha rotulo="Autonomia" valor={moto.autonomiaKm ? `${moto.autonomiaKm} km` : '—'} />
        <Linha rotulo="Potência" valor={moto.potenciaW ? `${moto.potenciaW} W` : '—'} />
        <Linha rotulo="Bateria agora" valor={`${moto.bateriaAtual ?? '—'}%`} />
      </Cartao>

      <LocalRetirada ponto={moto.pontoRetirada} />

      <fieldset className="mb-3">
        <legend className="mb-2 text-sm font-semibold text-brand-navy">Escolha o plano</legend>
        <div className="space-y-2">
          {planos?.map((p) => (
            <label
              key={p.id}
              className={cn(
                'flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl bg-white p-4 shadow-sm focus-within:ring-2 focus-within:ring-brand-blue',
                planoId === p.id ? 'border-2 border-brand-blue' : 'border border-border',
              )}
            >
              <input type="radio" name="plano" value={p.id} checked={planoId === p.id} onChange={() => setPlanoId(p.id)} className="h-5 w-5 accent-brand-blue" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-brand-navy">{p.nome}</span>
                  <span className="font-bold text-brand-blue">{brl(p.valorCentavos)}</span>
                </span>
                <span className="block text-sm text-muted">
                  {rotuloDuracaoPlano(p)} · caução {brl(p.caucaoCentavos)} · {p.franquiaKm ? `${p.franquiaKm} km` : 'km livre'}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {plano && (
        <p className="mb-3 text-sm text-muted">
          Total do 1º pagamento: <strong className="text-brand-navy">{brl(plano.valorCentavos + plano.caucaoCentavos)}</strong> (a caução volta para você no fim)
        </p>
      )}
      <Botao disabled={!planoId} carregando={reservar.isPending} onClick={() => reservar.mutate(undefined)}>
        Reservar e pagar
      </Botao>
      <p className="mt-2 text-center text-sm text-muted">Depois do pagamento, a moto fica reservada para você até a retirada.</p>
    </Tela>
  );
}
