'use client';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Card, CardTitle, Kpi, PageHeader } from '@/components/ui/primitives';
import { Status } from '@/components/status';
import { Mapa, type PontoMoto, type CercaMapa } from '@/components/mapa';
import { useGet } from '@/hooks/use-api';
import { useRealtime } from '@/lib/realtime';
import { brl, data } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

interface Kpis {
  frota: { total: number; porStatus: Record<string, number> };
  ocupacaoPercentual: number;
  receitaMesCentavos: number;
  inadimplencia: { valorCentavos: number; faturas: number; percentual: number };
  aReceberCentavos: number;
  locacoesVencendo3Dias: Array<{ id: string; dataFim: string; cliente: { nome: string }; moto: { nome: string; cor: string; chassi: string } }>;
  motosBloqueadas: number;
  chamadosAbertos: number;
  reservasAtivas: number;
  alertasAbertos: Record<string, number>;
}

export default function Dashboard() {
  const { data: k } = useGet<Kpis>('/dashboard/kpis', undefined, { refetchInterval: 60_000 });
  const { data: frota, refetch } = useGet<PontoMoto[]>('/rastreamento/frota');
  const { data: cercas } = useGet<CercaMapa[]>('/geofences');
  const [posicoes, setPosicoes] = useState<Record<string, { lat: number; lng: number; bateria: number | null; speedKmh: number }>>({});
  useRealtime<{ motoId: string; lat: number; lng: number; bateria: number | null; speedKmh: number }>(
    'moto:posicao',
    useCallback((e) => setPosicoes((p) => ({ ...p, [e.motoId]: e })), []),
  );
  useRealtime('moto:atualizada', useCallback(() => void refetch(), [refetch]));
  const motos = (frota ?? []).map((m) => {
    const p = posicoes[m.id];
    return p ? { ...m, ultimaLat: p.lat, ultimaLng: p.lng, bateriaAtual: p.bateria ?? m.bateriaAtual, velocidadeKmh: p.speedKmh, online: true } : m;
  });
  const alertas = Object.entries(k?.alertasAbertos ?? {});

  return (
    <>
      <PageHeader titulo="Dashboard" descricao="Visão geral da operação em tempo real" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo="Frota" valor={k?.frota.total ?? '—'} detalhe={`${k?.frota.porStatus.DISPONIVEL ?? 0} disponíveis · ${k?.frota.porStatus.LOCADA ?? 0} locadas`} />
        <Kpi titulo="Ocupação" valor={`${k?.ocupacaoPercentual ?? 0}%`} tom="verde" />
        <Kpi titulo="Receita do mês" valor={brl(k?.receitaMesCentavos)} detalhe={`A receber: ${brl(k?.aReceberCentavos)}`} />
        <Kpi titulo="Inadimplência" valor={brl(k?.inadimplencia.valorCentavos)} detalhe={`${k?.inadimplencia.faturas ?? 0} fatura(s) · ${k?.inadimplencia.percentual ?? 0}%`} tom={k?.inadimplencia.faturas ? 'vermelho' : undefined} />
        <Kpi titulo="Motos bloqueadas" valor={k?.motosBloqueadas ?? 0} tom={k?.motosBloqueadas ? 'vermelho' : undefined} />
        <Kpi titulo="Chamados abertos" valor={k?.chamadosAbertos ?? 0} tom={k?.chamadosAbertos ? 'amarelo' : undefined} />
        <Kpi titulo="Reservas ativas" valor={k?.reservasAtivas ?? 0} />
        <Kpi titulo="Alertas abertos" valor={alertas.reduce((s, [, n]) => s + n, 0)} tom={alertas.length ? 'amarelo' : undefined} detalhe={alertas.map(([t, n]) => `${rotulo(t)}: ${n}`).join(' · ') || undefined} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle>Frota no mapa</CardTitle>
          <Mapa motos={motos} cercas={cercas} />
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
            {[['#2E9E5B', 'Disponível'], ['#2E66A5', 'Locada'], ['#FCC917', 'Reservada/manutenção'], ['#D64545', 'Bloqueada'], ['#9AA1B1', 'Offline']].map(([c, t]) => (
              <span key={t} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{t}</span>
            ))}
          </div>
        </Card>
        <Card>
          <CardTitle>Vencendo em 3 dias</CardTitle>
          {k?.locacoesVencendo3Dias.length ? (
            <ul className="divide-y divide-border text-sm">
              {k.locacoesVencendo3Dias.map((l) => (
                <li key={l.id} className="py-2">
                  <Link href={`/painel/locacoes/${l.id}`} className="font-medium hover:text-brand-blue">{l.cliente.nome}</Link>
                  <p className="text-xs text-muted">{l.moto.nome || l.moto.chassi}{l.moto.cor ? ` · ${l.moto.cor}` : ""} · vence {data(l.dataFim)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nenhuma locação vencendo.</p>
          )}
          <CardTitle className="mt-6">Frota por status</CardTitle>
          <div className="flex flex-wrap gap-2">
            {Object.entries(k?.frota.porStatus ?? {}).map(([s, n]) => <span key={s} className="flex items-center gap-1"><Status valor={s} /> <span className="text-sm">{n}</span></span>)}
          </div>
        </Card>
      </div>
    </>
  );
}
