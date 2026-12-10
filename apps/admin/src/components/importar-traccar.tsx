'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowLeft, Loader2, RefreshCw } from 'lucide-react';
import type { DispositivoRastreador, DispositivosRastreadorResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { MotoForm } from '@/components/moto-form';
import { useGet } from '@/hooks/use-api';
import { cn, dataHora } from '@/lib/utils';

/**
 * Importar moto do Traccar: escolhe o dispositivo e abre o cadastro já com
 * Nome e Identificador preenchidos. Lista e formulário ficam no mesmo diálogo
 * (fluxo sequencial, sem empilhar modais).
 */
export function ImportarTraccar({ onFechar }: { onFechar: () => void }) {
  const [escolhido, setEscolhido] = useState<DispositivoRastreador | null>(null);

  if (escolhido) {
    return (
      <div className="space-y-4">
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setEscolhido(null)}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Escolher outro dispositivo
        </Button>
        <p className="text-sm text-muted">
          Nome e Identificador vieram do Traccar. Complete o CPF/CNPJ do pagador e o chassi.
        </p>
        <MotoForm onFechar={onFechar} sugestao={{ nome: escolhido.nome, imeiRastreador: escolhido.uniqueId }} />
      </div>
    );
  }
  return <ListaDispositivos onEscolher={setEscolhido} />;
}

function ListaDispositivos({ onEscolher }: { onEscolher: (d: DispositivoRastreador) => void }) {
  const [busca, setBusca] = useState('');
  const { data, isLoading, isFetching, error, refetch } = useGet<DispositivosRastreadorResponse>('/motos/rastreador/dispositivos');

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const todos = data?.dispositivos ?? [];
    return termo ? todos.filter((d) => d.nome.toLowerCase().includes(termo) || d.uniqueId.toLowerCase().includes(termo)) : todos;
  }, [data, busca]);

  if (isLoading) {
    return (
      <p className="flex items-center gap-2 py-8 text-sm text-muted" role="status">
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> Buscando dispositivos no Traccar…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3 py-4" role="alert">
        <p className="text-sm">Não deu para falar com o Traccar: {error.message}</p>
        <p className="text-sm text-muted">Confira o endereço e o token em Configurações → Integrações → Traccar.</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => refetch()}>
          <RefreshCw className="h-4 w-4" aria-hidden /> Tentar de novo
        </Button>
      </div>
    );
  }
  if (data?.provedor === 'mock') {
    return (
      <p className="py-4 text-sm" role="alert">
        O Traccar ainda não está ligado a esta empresa. Configure em{' '}
        <Link href="/painel/configuracoes" className="font-medium text-brand-blue underline">Configurações → Integrações</Link>{' '}
        e volte aqui.
      </p>
    );
  }

  const disponiveis = (data?.dispositivos ?? []).filter((d) => !d.motoId && !d.desativado).length;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Input
          aria-label="Buscar dispositivo"
          placeholder="Nome ou identificador"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          autoFocus
        />
        <Button type="button" variant="outline" className="min-h-11 min-w-11" onClick={() => refetch()} aria-label="Atualizar lista" loading={isFetching}>
          <RefreshCw className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <p className="text-xs text-muted" aria-live="polite">
        {data?.dispositivos.length ?? 0} no Traccar · {disponiveis} para importar
      </p>
      {filtrados.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">
          {busca ? `Nenhum dispositivo com "${busca}".` : 'O usuário do token não enxerga nenhum dispositivo no Traccar.'}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {filtrados.map((d) => (
            <li key={d.deviceId} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.nome}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <span className="font-mono">{d.uniqueId}</span>
                  <span className="flex items-center gap-1">
                    <span className={cn('h-2 w-2 rounded-full', d.online ? 'bg-success' : 'bg-muted')} aria-hidden />
                    {d.online ? 'Online' : `Offline${d.ultimaAtualizacao ? ` desde ${dataHora(d.ultimaAtualizacao)}` : ''}`}
                  </span>
                </p>
              </div>
              {d.motoId ? (
                <Link href={`/painel/frota/${d.motoId}`} className="inline-flex min-h-11 items-center text-sm font-medium text-brand-blue underline">
                  Já cadastrada
                </Link>
              ) : d.desativado ? (
                <span className="text-sm text-muted">Desativado no Traccar</span>
              ) : (
                <Button type="button" className="min-h-11" onClick={() => onEscolher(d)} aria-label={`Importar ${d.nome}`}>Importar</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
