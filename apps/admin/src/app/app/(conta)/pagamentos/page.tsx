'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { StatusCliente } from '@/components/cliente/status';
import { Abas, Carregando, Tela, Vazio } from '@/components/cliente/ui';
import { useGet } from '@/lib/cliente/hooks';
import type { Fatura } from '@/lib/cliente/tipos';
import { brl, data } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

export default function Pagamentos() {
  const [aba, setAba] = useState<'abertos' | 'pagos'>('abertos');
  const { data: faturas, isLoading } = useGet<Fatura[]>('/me/pagamentos', { status: aba });
  return (
    <Tela titulo="Pagamentos" sub="PIX, cartão ou na loja">
      <Abas
        rotulo="Situação das faturas"
        valor={aba}
        onChange={setAba}
        opcoes={[
          ['abertos', 'Em aberto'],
          ['pagos', 'Pagos'],
        ]}
      />
      {aba === 'abertos' && <p className="mb-3 text-sm text-muted">Fatura vencida pode bloquear a moto depois da tolerância. O desbloqueio é automático quando o pagamento é confirmado.</p>}
      {isLoading ? (
        <Carregando />
      ) : !faturas?.length ? (
        <Vazio titulo={aba === 'abertos' ? 'Nenhuma fatura em aberto' : 'Nenhum pagamento ainda'} texto={aba === 'abertos' ? 'Tudo em dia por aqui.' : undefined} />
      ) : (
        <ul className="space-y-3">
          {faturas.map((f) => (
            <li key={f.id}>
              <Link
                href={`/app/pagamentos/${f.id}`}
                className={`flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm transition-colors duration-150 hover:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${f.status === 'ATRASADO' ? 'border-2 border-danger' : 'border border-border'}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-lg font-bold text-brand-navy">{brl(f.valorCentavos)}</p>
                    <StatusCliente valor={f.status} />
                  </div>
                  <p className="truncate text-sm text-muted">
                    {f.descricao ?? rotulo(f.tipo)} · {f.status === 'PAGO' ? `pago em ${data(f.pagoEm)}` : `vence ${data(f.vencimento)}`}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Tela>
  );
}
