'use client';
import { useState } from 'react';
import { Hotel } from 'lucide-react';
import { Botao, Cartao } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useAcao, useGet } from '@/lib/cliente/hooks';
import { data } from '@/lib/utils';

interface Convenio { id: string; nome: string; validoAte: string }

/**
 * Hóspede de hotel parceiro: digita o código entregue pela recepção e libera os planos exclusivos
 * até o check-out. Mostra os convênios já liberados.
 */
export function CodigoConvenio() {
  const meus = useGet<Convenio[]>('/me/convenios');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const usar = useAcao(() => apiCliente<{ convenio: { nome: string }; validoAte: string }>('/me/convenios/codigo', { body: { codigo } }), {
    onSucesso: () => setCodigo(''),
    sucesso: 'Planos exclusivos liberados',
  });
  const enviar = () => {
    if (codigo.replace(/[^A-Za-z0-9]/g, '').length < 4) {
      setErro('Digite o código completo que a recepção entregou.');
      return;
    }
    setErro(null);
    usar.mutate(undefined);
  };

  return (
    <Cartao>
      <p className="flex items-center gap-2 font-semibold text-brand-navy">
        <Hotel className="h-5 w-5 text-brand-blue" aria-hidden /> Hóspede de hotel parceiro?
      </p>
      {!!meus.data?.length && (
        <ul className="mt-2 space-y-1 text-sm text-brand-navy">
          {meus.data.map((c) => (
            <li key={c.id}>
              Planos {c.nome} liberados até <strong>{data(c.validoAte)}</strong>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor="codigo-convenio" className="mt-2 block text-sm text-muted">
        Use o código da recepção para ver os planos exclusivos.
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="codigo-convenio"
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value.toUpperCase());
            setErro(null);
          }}
          onBlur={() => codigo && codigo.replace(/[^A-Za-z0-9]/g, '').length < 4 && setErro('Digite o código completo que a recepção entregou.')}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="ABCD-1234"
          aria-invalid={!!erro}
          aria-describedby={erro ? 'codigo-convenio-erro' : undefined}
          className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-white px-4 text-base uppercase tracking-widest outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20"
        />
        <Botao className="w-auto shrink-0 px-5" carregando={usar.isPending} onClick={enviar}>
          Usar código
        </Botao>
      </div>
      {erro && (
        <p id="codigo-convenio-erro" className="mt-1 text-sm text-danger">
          {erro}
        </p>
      )}
    </Cartao>
  );
}
