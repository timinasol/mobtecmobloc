'use client';
import { useState } from 'react';
import { CreditCard } from 'lucide-react';
import { Cartao, Carregando, Confirmar, Tela, Vazio } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useAcao, useGet } from '@/lib/cliente/hooks';

interface CartaoSalvo { id: string; bandeira: string | null; ultimos4: string | null; validadeMes: number | null; validadeAno: number | null; principal: boolean }

const nome = (c: CartaoSalvo) => `${c.bandeira?.toUpperCase() ?? 'Cartão'} final ${c.ultimos4 ?? '????'}`;

export default function Cartoes() {
  const { data, isLoading } = useGet<CartaoSalvo[]>('/me/cartoes');
  const [remover, setRemover] = useState<CartaoSalvo | null>(null);
  const acao = useAcao((id: string) => apiCliente(`/me/cartoes/${id}`, { method: 'DELETE' }), { sucesso: 'Cartão removido', onSucesso: () => setRemover(null) });

  return (
    <Tela titulo="Cartões salvos" sub="Ficam guardados na Pagar.me. Para salvar um, marque a opção ao pagar com cartão." voltar="/app/perfil">
      {isLoading ? (
        <Carregando linhas={1} />
      ) : !data?.length ? (
        <Vazio titulo="Nenhum cartão salvo" />
      ) : (
        data.map((c) => (
          <Cartao key={c.id} className="flex items-center gap-3">
            <CreditCard className="h-6 w-6 shrink-0 text-brand-blue" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-brand-navy">
                {c.bandeira?.toUpperCase()} •••• {c.ultimos4}
                {c.principal ? <span className="ml-2 text-xs font-medium text-muted">principal</span> : null}
              </p>
              <p className="text-sm text-muted">
                Validade {String(c.validadeMes ?? '').padStart(2, '0')}/{c.validadeAno}
              </p>
            </div>
            <button type="button" onClick={() => setRemover(c)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
              Remover
            </button>
          </Cartao>
        ))
      )}
      <Confirmar
        aberto={!!remover}
        titulo={remover ? `Remover o ${nome(remover)}?` : ''}
        texto="Para usar de novo, você digita os dados na próxima compra."
        acao="Remover cartão"
        carregando={acao.isPending}
        onConfirmar={() => remover && acao.mutate(remover.id)}
        onCancelar={() => setRemover(null)}
      />
    </Tela>
  );
}
