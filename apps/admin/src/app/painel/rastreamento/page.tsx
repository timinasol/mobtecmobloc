'use client';
import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { MotoNome } from '@/components/moto';
import { Card, CardTitle, Field, Input, PageHeader } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Bateria, Status } from '@/components/status';
import { Mapa, type CercaMapa, type PontoMoto } from '@/components/mapa';
import { useGet } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';
import { dataHora } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

type MotoFrota = PontoMoto & { ultimaComunicacaoEm: string | null; ignicao: boolean | null };
interface Comando { id: string; tipo: string; origem: string; status: string; motivo: string; criadoEm: string; moto: { nome: string; cor: string; chassi: string }; usuario: { nome: string } | null }

export default function RastreamentoPage() {
  const { data: frota, refetch } = useGet<MotoFrota[]>('/rastreamento/frota');
  const { data: cercas } = useGet<CercaMapa[]>('/geofences');
  const { data: comandos } = useGet<Comando[]>('/rastreamento/comandos');
  const [ao, setAo] = useState<Record<string, Partial<MotoFrota>>>({});
  const [sel, setSel] = useState<MotoFrota | null>(null);
  const hoje = new Date();
  const [periodo, setPeriodo] = useState({ de: new Date(hoje.getTime() - 86_400_000).toISOString().slice(0, 16), ate: hoje.toISOString().slice(0, 16) });
  const [rota, setRota] = useState<{ pontos: Array<[number, number]>; km: number } | null>(null);

  useRealtime<{ motoId: string; lat: number; lng: number; bateria: number | null; speedKmh: number; ignition: boolean | null; fixTime: string }>(
    'moto:posicao',
    useCallback((e) => setAo((p) => ({ ...p, [e.motoId]: { ultimaLat: e.lat, ultimaLng: e.lng, bateriaAtual: e.bateria, velocidadeKmh: e.speedKmh, ignicao: e.ignition, ultimaComunicacaoEm: e.fixTime, online: true } })), []),
  );
  useRealtime('moto:atualizada', useCallback(() => void refetch(), [refetch]));
  const motos = (frota ?? []).map((m) => ({ ...m, ...ao[m.id] }) as MotoFrota);

  async function carregarRota() {
    if (!sel) return;
    const r = await api<{ kmPercorridos: number; pontos: Array<{ lat: number; lng: number }> }>(`/rastreamento/motos/${sel.id}/rota`, { query: { de: new Date(periodo.de).toISOString(), ate: new Date(periodo.ate).toISOString() } });
    setRota({ pontos: r.pontos.map((p) => [p.lat, p.lng]), km: r.kmPercorridos });
  }

  return (
    <>
      <PageHeader titulo="Rastreamento" descricao="Posições em tempo real via Traccar · bloqueio na ficha da moto" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <Mapa motos={motos} cercas={cercas} rota={rota?.pontos} onClickMoto={(m) => { setSel(m as MotoFrota); setRota(null); }} altura={560} />
        </Card>
        <Card>
          {sel ? (
            <>
              <CardTitle>{sel.modelo} · <span className="font-mono">{sel.chassi}</span></CardTitle>
              <div className="space-y-2 text-sm">
                <p className="flex items-center gap-2"><Status valor={sel.status} /> {sel.bloqueada && <Status valor="BLOQUEADA" />}</p>
                <p>Bateria: <Bateria valor={(ao[sel.id]?.bateriaAtual as number | undefined) ?? sel.bateriaAtual} /></p>
                <p>Velocidade: {ao[sel.id]?.velocidadeKmh ?? sel.velocidadeKmh ?? 0} km/h</p>
                <p>Última posição: {dataHora((ao[sel.id]?.ultimaComunicacaoEm as string | undefined) ?? sel.ultimaComunicacaoEm)}</p>
                <Link className="text-brand-blue" href={`/painel/frota/${sel.id}`}>Abrir ficha / bloquear →</Link>
              </div>
              <CardTitle className="mt-6">Histórico de rota</CardTitle>
              <div className="grid gap-2">
                <Field label="De"><Input type="datetime-local" value={periodo.de} onChange={(e) => setPeriodo({ ...periodo, de: e.target.value })} /></Field>
                <Field label="Até"><Input type="datetime-local" value={periodo.ate} onChange={(e) => setPeriodo({ ...periodo, ate: e.target.value })} /></Field>
                <Button variant="outline" onClick={carregarRota}>Ver rota</Button>
                {rota && <p className="text-sm">{rota.pontos.length} posições · {rota.km} km</p>}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">Clique em uma moto no mapa.</p>
          )}
        </Card>
      </div>
      <CardTitle className="mt-6">Log de comandos</CardTitle>
      <Tabela linhas={comandos} chave={(c) => c.id} vazio="Nenhum comando." colunas={[
        { titulo: 'Quando', render: (c) => dataHora(c.criadoEm) },
        { titulo: 'Moto', render: (c) => <MotoNome moto={c.moto} /> },
        { titulo: 'Comando', render: (c) => rotulo(c.tipo) },
        { titulo: 'Origem', render: (c) => c.usuario?.nome ?? rotulo(c.origem) },
        { titulo: 'Status', render: (c) => <Status valor={c.status} /> },
        { titulo: 'Motivo', render: (c) => <span className="text-xs">{c.motivo}</span> },
      ]} />
    </>
  );
}
