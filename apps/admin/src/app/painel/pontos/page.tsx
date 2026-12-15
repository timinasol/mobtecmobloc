'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardTitle, Field, Input, PageHeader } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Mapa } from '@/components/mapa';
import { toast } from 'sonner';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { useAuth } from '@/lib/auth';
import { rotulo } from '@/lib/rotulos';

interface Ponto { id: string; nome: string; endereco: string; lat: number; lng: number; horario: string | null; ativo: boolean; estoque: Record<string, number> }

export default function PontosPage() {
  const { data, isLoading } = useGet<Ponto[]>('/pontos');
  const [f, setF] = useState({ nome: '', endereco: '', horario: '', lat: '', lng: '' });
  const { tem } = useAuth();
  const vincular = useAcao((pontoId: string) => post<{ motos: number }>(`/pontos/${pontoId}/vincular-motos`, { todas: false }), {
    invalidar: [['/pontos']],
    onSucesso: (r) => toast.success(r.motos ? `${r.motos} moto(s) agora retiram e devolvem neste ponto.` : 'Todas as motos já têm ponto.'),
  });
  const criar = useAcao(() => post('/pontos', { nome: f.nome, endereco: f.endereco, horario: f.horario || undefined, lat: Number(f.lat), lng: Number(f.lng) }), { sucesso: 'Ponto criado', onSucesso: () => setF({ nome: '', endereco: '', horario: '', lat: '', lng: '' }) });
  return (
    <>
      <PageHeader titulo="Pontos de retirada e pátios" descricao="Estoque de motos por local" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <Mapa motos={(data ?? []).map((p) => ({ id: p.id, chassi: p.endereco, modelo: p.nome, status: 'DISPONIVEL', bloqueada: false, bateriaAtual: null, velocidadeKmh: null, ultimaLat: p.lat, ultimaLng: p.lng }))} onClickMapa={(lat, lng) => setF({ ...f, lat: lat.toFixed(6), lng: lng.toFixed(6) })} altura={380} />
          <p className="mt-2 text-xs text-muted">Clique no mapa para preencher a localização do novo ponto.</p>
        </Card>
        <Card>
          <CardTitle>Novo ponto</CardTitle>
          <div className="grid gap-3">
            <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
            <Field label="Endereço"><Input value={f.endereco} onChange={(e) => setF({ ...f, endereco: e.target.value })} /></Field>
            <Field label="Horário"><Input value={f.horario} onChange={(e) => setF({ ...f, horario: e.target.value })} placeholder="Seg–Sáb 8h–18h" /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="Lat"><Input value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} /></Field><Field label="Lng"><Input value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} /></Field></div>
            <Button disabled={!f.nome || !f.endereco || !f.lat} loading={criar.isPending} onClick={() => criar.mutate(undefined)}>Salvar</Button>
          </div>
        </Card>
      </div>
      <Tabela carregando={isLoading} linhas={data} chave={(p) => p.id} colunas={[
        { titulo: 'Nome', render: (p) => p.nome },
        { titulo: 'Endereço', render: (p) => p.endereco },
        { titulo: 'Horário', render: (p) => p.horario ?? '—' },
        { titulo: 'Estoque', render: (p) => Object.entries(p.estoque).map(([s, n]) => `${rotulo(s).toLowerCase()}: ${n}`).join(' · ') || '—' },
        ...(tem('pontos.gerenciar') ? [{ titulo: '', render: (p: Ponto) => p.ativo && <Button variant="outline" loading={vincular.isPending && vincular.variables === p.id} onClick={() => vincular.mutate(p.id)}>Usar nas motos sem ponto</Button> }] : []),
      ]} />
      <p className="mt-2 text-xs text-muted">O app mostra este endereço ao cliente para retirar e devolver a moto, com rota até o local. Motos novas recebem o ponto sozinhas quando só existe um.</p>
    </>
  );
}
