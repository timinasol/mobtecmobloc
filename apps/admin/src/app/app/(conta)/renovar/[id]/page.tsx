'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { rotuloDuracaoPlano } from '@mobloc/shared';
import { Botao, Carregando, Tela } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useAcao, useGet } from '@/lib/cliente/hooks';
import type { Plano } from '@/lib/cliente/tipos';
import { brl, cn } from '@/lib/utils';

export default function Renovar() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: planos, isLoading } = useGet<Plano[]>('/planos');
  const [planoId, setPlanoId] = useState<string | null>(null);
  const renovar = useAcao(() => apiCliente<{ pagamentos?: Array<{ id: string }> }>(`/me/locacoes/${id}/renovar`, { body: { planoId } }), {
    onSucesso: (r) => {
      const pag = r.pagamentos?.[0];
      router.replace(pag ? `/app/pagamentos/${pag.id}` : '/app');
    },
  });

  return (
    <Tela titulo="Renovar locação" sub="O novo período começa quando o atual termina: você não perde nenhum dia." voltar="/app">
      {isLoading ? (
        <Carregando linhas={2} />
      ) : (
        <fieldset className="mb-3">
          <legend className="mb-2 text-sm font-semibold text-brand-navy">Escolha o plano</legend>
          <div className="space-y-2">
            {planos?.map((p) => (
              <label
                key={p.id}
                className={cn('flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-white p-4 shadow-sm focus-within:ring-2 focus-within:ring-brand-blue', planoId === p.id ? 'border-2 border-brand-blue' : 'border border-border')}
              >
                <input type="radio" name="plano" checked={planoId === p.id} onChange={() => setPlanoId(p.id)} className="h-5 w-5 accent-brand-blue" />
                <span className="flex flex-1 items-center justify-between gap-3">
                  <span className="font-semibold text-brand-navy">
                    {p.nome} · {rotuloDuracaoPlano(p)}
                  </span>
                  <span className="font-bold text-brand-blue">{brl(p.valorCentavos)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Botao disabled={!planoId} carregando={renovar.isPending} onClick={() => renovar.mutate(undefined)}>
        Renovar e pagar
      </Botao>
      <p className="mt-2 text-center text-sm text-muted">Geramos um aditivo de renovação para você assinar aqui mesmo. A renovação vale depois do pagamento.</p>
    </Tela>
  );
}
