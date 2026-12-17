'use client';
import { useState } from 'react';
import { Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MotoNome } from '@/components/moto';
import { Card, CardTitle, Field, Input, PageHeader, Select } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Badge } from '@/components/ui/primitives';
import { Mapa, type CercaMapa } from '@/components/mapa';
import { del, patch, post, useAcao, useGet } from '@/hooks/use-api';
import { dataHora } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

type Cerca = CercaMapa & { acao: string; ativo: boolean };
interface Evento { id: string; tipo: string; ocorridoEm: string; geofence: { nome: string }; moto: { nome: string; cor: string; chassi: string } }

export default function CercasPage() {
  const { data: cercas } = useGet<Cerca[]>('/geofences');
  const { data: eventos } = useGet<Evento[]>('/geofences/eventos');
  const [pontos, setPontos] = useState<Array<[number, number]>>([]);
  const [f, setF] = useState({ nome: '', tipo: 'PERMITIDA', acao: 'ALERTA' });
  const salvar = useAcao(() => {
    const anel = pontos.map(([lat, lng]) => [lng, lat]);
    return post('/geofences', { ...f, geojson: { type: 'Polygon', coordinates: [[...anel, anel[0]]] } });
  }, { sucesso: 'Cerca criada', onSucesso: () => { setPontos([]); setF({ ...f, nome: '' }); } });
  const alternar = useAcao((c: Cerca) => patch(`/geofences/${c.id}`, { ativo: !c.ativo }), { sucesso: 'Cerca atualizada' });
  const remover = useAcao((id: string) => del(`/geofences/${id}`), { sucesso: 'Cerca removida' });

  return (
    <>
      <PageHeader titulo="Cercas virtuais" descricao="Clique no mapa para desenhar o polígono. Saída da área permitida ou entrada em área proibida gera alerta (e bloqueio, se configurado)." />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <Mapa cercas={cercas} desenho={pontos} onClickMapa={(lat, lng) => setPontos([...pontos, [lat, lng]])} altura={520} ajustar={false} />
        </Card>
        <Card>
          <CardTitle>Nova cerca</CardTitle>
          <div className="grid gap-3">
            <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Área urbana" /></Field>
            <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option value="PERMITIDA">Área permitida</option><option value="PATIO">Pátio</option><option value="PROIBIDA">Área proibida</option></Select></Field>
            <Field label="Ação" dica="Bloqueio respeita a trava de velocidade (só com a moto parada)"><Select value={f.acao} onChange={(e) => setF({ ...f, acao: e.target.value })}><option value="ALERTA">Somente alerta</option><option value="BLOQUEIO">Alerta + bloqueio progressivo</option></Select></Field>
            <p className="text-sm text-muted">{pontos.length} ponto(s) marcados {pontos.length < 3 && '— mínimo 3'}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={!pontos.length} onClick={() => setPontos(pontos.slice(0, -1))}><Undo2 className="h-4 w-4" /> Desfazer</Button>
              <Button variant="ghost" size="sm" onClick={() => setPontos([])}>Limpar</Button>
            </div>
            <Button disabled={pontos.length < 3 || f.nome.length < 2} loading={salvar.isPending} onClick={() => salvar.mutate(undefined)}>Salvar cerca</Button>
          </div>
          <CardTitle className="mt-6">Cercas</CardTitle>
          {cercas?.map((c) => (
            <div key={c.id} className="flex items-center gap-2 border-b border-border py-2 text-sm">
              <span className="flex-1">{c.nome}</span>
              <Badge tom={c.tipo === 'PROIBIDA' ? 'vermelho' : c.tipo === 'PATIO' ? 'azul' : 'verde'}>{rotulo(c.tipo)}</Badge>
              {c.acao === 'BLOQUEIO' && <Badge tom="vermelho">bloqueia</Badge>}
              <button className="text-xs text-brand-blue" onClick={() => alternar.mutate(c)}>{c.ativo ? 'desativar' : 'ativar'}</button>
              <button onClick={() => remover.mutate(c.id)} aria-label="Remover"><Trash2 className="h-4 w-4 text-muted hover:text-danger" /></button>
            </div>
          ))}
        </Card>
      </div>
      <CardTitle className="mt-6">Eventos de entrada/saída</CardTitle>
      <Tabela linhas={eventos} chave={(e) => e.id} vazio="Nenhum evento." colunas={[
        { titulo: 'Quando', render: (e) => dataHora(e.ocorridoEm) },
        { titulo: 'Cerca', render: (e) => e.geofence.nome },
        { titulo: 'Moto', render: (e) => <MotoNome moto={e.moto} /> },
        { titulo: 'Evento', render: (e) => e.tipo === 'SAIDA' ? '⬅️ Saída' : '➡️ Entrada' },
      ]} />
    </>
  );
}
