'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChevronRight, ExternalLink, Search } from 'lucide-react';
import { duracaoCurta, hexDaCor } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Badge, Input, PageHeader, Select } from '@/components/ui/primitives';
import { useGet } from '@/hooks/use-api';
import { dataHora } from '@/lib/utils';

/** Pattern 1 — List / Index: locações vencidas ou terminando, da mais urgente para a menos. */

interface Item {
  locacaoId: string;
  status: 'ATIVA' | 'VENCIDA';
  fim: string;
  renovacaoPendente: string | null;
  cliente: { id: string; nome: string; telefone: string | null };
  moto: { id: string; nome: string; chassi: string; modelo: string; cor: string; bloqueada: boolean; bateria: number | null; lat: number | null; lng: number | null; ultimaComunicacaoEm: string | null };
  ponto: { nome: string; lat: number; lng: number } | null;
  situacao: 'NO_PONTO' | 'A_CAMINHO' | 'SE_AFASTANDO' | 'EM_MOVIMENTO' | 'PARADA' | 'SEM_SINAL' | 'SEM_POSICAO' | 'SEM_PONTO';
  distanciaM: number | null;
  etaMin: number | null;
  minutosParaFim: number;
  deveAtrasar: boolean;
  prioridade: 1 | 2 | 3;
}

const SITUACAO: Record<Item['situacao'], [string, 'verde' | 'amarelo' | 'vermelho' | 'neutro' | 'azul']> = {
  NO_PONTO: ['No ponto', 'verde'],
  A_CAMINHO: ['A caminho do ponto', 'azul'],
  SE_AFASTANDO: ['Se afastando do ponto', 'vermelho'],
  EM_MOVIMENTO: ['Em movimento', 'amarelo'],
  PARADA: ['Parada', 'neutro'],
  SEM_SINAL: ['Sem sinal', 'vermelho'],
  SEM_POSICAO: ['Sem posição', 'vermelho'],
  SEM_PONTO: ['Sem ponto definido', 'amarelo'],
};

const FILTROS = {
  '': 'Todas',
  urgentes: 'Precisam de atenção',
  vencidas: 'Vencidas',
  atrasar: 'Vão atrasar',
  ponto: 'No ponto',
} as const;
type Filtro = keyof typeof FILTROS;
const POR_PAGINA = 25;

function distancia(m: number | null) {
  if (m === null) return '—';
  return m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
}

function rota(i: Item) {
  if (!i.ponto || i.moto.lat === null || i.moto.lng === null) return null;
  return `https://www.google.com/maps/dir/?api=1&origin=${i.moto.lat},${i.moto.lng}&destination=${i.ponto.lat},${i.ponto.lng}&travelmode=driving`;
}

export default function DevolucoesPage() {
  const { data, isLoading, dataUpdatedAt } = useGet<Item[]>('/rastreamento/devolucoes', undefined, { refetchInterval: 30_000 });
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('');
  const [pagina, setPagina] = useState(1);

  const linhas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (data ?? []).filter((i) => {
      if (q && ![i.cliente.nome, i.moto.nome, i.moto.chassi, i.ponto?.nome ?? ''].some((t) => t.toLowerCase().includes(q))) return false;
      if (filtro === 'urgentes') return i.prioridade === 1;
      if (filtro === 'vencidas') return i.status === 'VENCIDA';
      if (filtro === 'atrasar') return i.deveAtrasar;
      if (filtro === 'ponto') return i.situacao === 'NO_PONTO';
      return true;
    });
  }, [data, busca, filtro]);
  const total = Math.max(1, Math.ceil(linhas.length / POR_PAGINA));
  const atual = Math.min(pagina, total);
  const visiveis = linhas.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);

  return (
    <>
      <PageHeader
        titulo="Devoluções"
        descricao="Locações vencidas e que terminam nas próximas 24 h. As mais urgentes ficam no topo; a lista se atualiza a cada 30 s."
      />
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="grid w-full min-w-0 flex-1 gap-1 text-sm font-medium sm:max-w-sm">
          <span className="flex items-center gap-1.5"><Search className="h-4 w-4 text-muted" aria-hidden /> Buscar</span>
          <Input className="h-11" value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} placeholder="Cliente, moto, chassi ou ponto" />
        </label>
        <label className="grid w-full gap-1 text-sm font-medium sm:w-auto">
          Filtrar
          <Select className="h-11 w-full sm:w-56" value={filtro} onChange={(e) => { setFiltro(e.target.value as Filtro); setPagina(1); }}>
            {Object.entries(FILTROS).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </Select>
        </label>
      </div>
      {filtro && (
        <div className="mb-3 flex items-center gap-2 text-sm">
          <Badge tom="azul">{FILTROS[filtro]}</Badge>
          <button type="button" className="min-h-11 px-2 text-brand-blue underline-offset-2 hover:underline" onClick={() => setFiltro('')}>Limpar filtro</button>
        </div>
      )}

      <div className="relative overflow-x-auto rounded-xl border border-border bg-white">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="bg-bg text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Cliente</th>
              <th className="px-4 py-3 font-medium">Moto</th>
              <th className="px-4 py-3 font-medium">Fim da locação ↑</th>
              <th className="px-4 py-3 font-medium">Onde está</th>
              <th className="px-4 py-3 font-medium">Até o ponto</th>
              <th className="px-4 py-3 font-medium"><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-muted">Carregando devoluções…</td></tr>
            ) : !visiveis.length ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-muted">{data?.length ? 'Nenhuma devolução com esse filtro.' : 'Nenhuma locação vencida ou terminando nas próximas 24 h.'}</td></tr>
            ) : visiveis.map((i) => {
              const [rotulo, tom] = SITUACAO[i.situacao];
              const link = rota(i);
              return (
                <tr key={i.locacaoId} className={i.prioridade === 1 ? 'bg-red-50/50' : undefined}>
                  <td className="px-4 py-3">
                    <Link href={`/painel/locacoes/${i.locacaoId}`} className="font-medium text-brand-blue hover:underline">{i.cliente.nome}</Link>
                    <div className="text-xs text-muted">{i.cliente.telefone ?? 'sem telefone'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span aria-hidden className="h-3 w-3 shrink-0 rounded-full border border-border" style={{ backgroundColor: hexDaCor(i.moto.cor) }} />
                      <span>{i.moto.nome}</span>
                      {i.moto.bloqueada && <Badge tom="vermelho">bloqueada</Badge>}
                    </div>
                    <div className="font-mono text-xs text-muted">{i.moto.chassi}{i.moto.bateria !== null ? ` · ${i.moto.bateria}%` : ''}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{dataHora(i.fim)}</div>
                    <div className={i.minutosParaFim <= 0 ? 'text-xs font-medium text-danger' : 'text-xs text-muted'}>
                      {i.minutosParaFim <= 0 ? `venceu há ${duracaoCurta(-i.minutosParaFim * 60_000)}` : `faltam ${duracaoCurta(i.minutosParaFim * 60_000)}`}
                    </div>
                    {i.renovacaoPendente && <div className="text-xs text-muted">renovação {i.renovacaoPendente === 'PENDENTE_PAGAMENTO' ? 'aguardando pagamento' : 'aguardando assinatura'}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tom={tom}>{rotulo}</Badge>
                    {i.moto.ultimaComunicacaoEm && <div className="mt-1 text-xs text-muted">sinal {dataHora(i.moto.ultimaComunicacaoEm)}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div>{distancia(i.distanciaM)}{i.etaMin ? ` · ~${duracaoCurta(i.etaMin * 60_000)}` : ''}</div>
                    <div className="text-xs text-muted">{i.ponto?.nome ?? 'defina o ponto da moto'}</div>
                    {i.deveAtrasar && <div className="text-xs font-medium text-danger">não chega antes do fim</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {link && (
                        <a href={link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-brand-blue hover:bg-bg">
                          Ver rota <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      )}
                      <Link href={`/painel/locacoes/${i.locacaoId}`} aria-label={`Abrir locação de ${i.cliente.nome}`} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-bg">
                        <ChevronRight className="h-4 w-4" aria-hidden />
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{linhas.length} locação(ões) · página {atual} de {total}{dataUpdatedAt ? ` · atualizado ${new Date(dataUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="min-h-11" disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>Anterior</Button>
          <Button size="sm" variant="outline" className="min-h-11" disabled={atual >= total} onClick={() => setPagina(atual + 1)}>Próxima</Button>
        </div>
      </div>
    </>
  );
}
