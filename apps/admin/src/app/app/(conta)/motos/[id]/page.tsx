'use client';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { toast } from 'sonner';
import { rotuloDuracaoPlano } from '@mobloc/shared';
import { MotoIcone } from '@/components/moto';
import { LocalRetirada } from '@/components/cliente/local-retirada';
import { Botao, Cartao, Carregando, Linha, Tela, Vazio } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useAcao, useGet } from '@/lib/cliente/hooks';
import type { MotoDisponivel, Plano } from '@/lib/cliente/tipos';
import { brl, cn } from '@/lib/utils';

export default function MotoDetalhePagina() {
  return (
    <Suspense fallback={<Tela voltar="/app/motos"><Carregando /></Tela>}>
      <MotoDetalhe />
    </Suspense>
  );
}

function MotoDetalhe() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const trocar = useSearchParams().get('trocar');
  const voltar = trocar ? `/app/motos?trocar=${encodeURIComponent(trocar)}` : '/app/motos';
  const motos = useGet<MotoDisponivel[]>('/me/motos-disponiveis');
  const { data: planos } = useGet<Plano[]>('/planos');
  const moto = motos.data?.find((m) => m.id === id);
  const [planoId, setPlanoId] = useState<string | null>(null);
  const plano = planos?.find((p) => p.id === planoId);

  const reservar = useAcao(() => apiCliente<{ pagamento: { id: string } }>('/me/reservas', { body: { motoId: id, planoId } }), {
    onSucesso: (r) => {
      toast.success('Moto reservada! Pague e retire dentro do prazo para não perder a reserva.');
      router.replace(`/app/pagamentos/${r.pagamento.id}`);
    },
  });
  const trocarMoto = useAcao(() => apiCliente(`/me/reservas/${trocar}/trocar-moto`, { body: { motoId: id } }), {
    sucesso: 'Moto trocada. O prazo de retirada continua o mesmo.',
    onSucesso: () => router.replace('/app'),
  });

  if (motos.isLoading) {
    return (
      <Tela voltar={voltar}>
        <Carregando />
      </Tela>
    );
  }
  if (!moto) {
    return (
      <Tela voltar={voltar} titulo="Moto indisponível">
        <Vazio titulo="Esta moto acabou de ser reservada" texto="Escolha outra na lista." />
      </Tela>
    );
  }

  return (
    <Tela voltar={voltar}>
      <div className="mb-4 flex items-center gap-3">
        <MotoIcone cor={moto.cor} tamanho="lg" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold text-brand-navy">{moto.nome}</h1>
        </div>
      </div>

      <Cartao>
        <Linha rotulo="Autonomia" valor={moto.autonomiaKm ? `${moto.autonomiaKm} km` : '—'} />
        <Linha rotulo="Potência" valor={moto.potenciaW ? `${moto.potenciaW} W` : '—'} />
        <Linha rotulo="Bateria agora" valor={`${moto.bateriaAtual ?? '—'}%`} />
      </Cartao>

      <LocalRetirada ponto={moto.pontoRetirada} />

      {trocar ? (
        <>
          <Botao carregando={trocarMoto.isPending} onClick={() => trocarMoto.mutate(undefined)}>
            Trocar para esta moto
          </Botao>
          <p className="mt-2 text-center text-sm text-muted">O plano, o pagamento e o prazo de retirada continuam os mesmos.</p>
        </>
      ) : (
        <>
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
                      {rotuloDuracaoPlano(p)} · {p.caucaoCentavos ? `caução ${brl(p.caucaoCentavos)}` : 'sem caução'} · {p.franquiaKm ? `${p.franquiaKm} km` : 'km livre'}
                    </span>
                    {p.convenio && <span className="mt-0.5 block text-sm font-medium text-brand-blue">Exclusivo para hóspedes {p.convenio.nome}</span>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {plano && (
            <p className="mb-3 text-sm text-muted">
              Total do 1º pagamento: <strong className="text-brand-navy">{brl(plano.valorCentavos + plano.caucaoCentavos)}</strong>
              {plano.caucaoCentavos ? ' (a caução volta para você no fim)' : ''}
            </p>
          )}
          <Botao disabled={!planoId} carregando={reservar.isPending} onClick={() => reservar.mutate(undefined)}>
            Reservar e pagar
          </Botao>
          <p className="mt-2 text-center text-sm text-muted">Pague pelo app e retire no ponto dentro do prazo. Se não retirar a tempo, a reserva é cancelada.</p>
        </>
      )}
    </Tela>
  );
}
