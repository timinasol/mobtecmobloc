'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MotoNome } from '@/components/moto';
import { Dialog } from '@/components/ui/dialog';
import { Card, CardTitle, Field, Input, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { patch, post, useAcao, useGet } from '@/hooks/use-api';
import { brl, data, reaisParaCentavos } from '@/lib/utils';
import { mascaraMoeda } from '@mobloc/shared';
import { rotulo } from '@/lib/rotulos';
import { useAuth } from '@/lib/auth';

interface OS { id: string; tipo: string; status: string; descricao: string; oficina: string | null; custoCentavos: number; abertaEm: string; concluidaEm: string | null; moto: { nome: string; cor: string; chassi: string; modelo: string; hodometroKm: number } }

export default function ManutencaoPage() {
  const [status, setStatus] = useState('');
  const { data: r, isLoading } = useGet<{ data: OS[] }>('/manutencoes', { status, pageSize: 50 });
  const { data: preventivas } = useGet<Array<{ id: string; moto: { nome: string; cor: string; chassi: string; modelo: string; hodometroKm: number }; proximaKm: number | null; proximaData: string | null }>>('/manutencoes/preventivas-pendentes');
  const { tem } = useAuth();
  const podeGerir = tem('manutencoes.gerenciar');
  const [nova, setNova] = useState(false);
  const [concluir, setConcluir] = useState<OS | null>(null);
  return (
    <>
      <PageHeader titulo="Manutenção" descricao="Abrir uma OS coloca a moto em manutenção; ao concluir, ela volta a ficar disponível" acoes={podeGerir && <Button onClick={() => setNova(true)}><Plus className="h-4 w-4" /> Nova OS</Button>} />
      {!!preventivas?.length && (
        <Card className="mb-6 border-l-4 border-l-brand-yellow">
          <CardTitle>Preventivas vencidas</CardTitle>
          {preventivas.map((p) => <p key={p.id} className="text-sm">{p.moto.modelo} · {p.moto.chassi} — {p.proximaKm ? `${p.moto.hodometroKm}/${p.proximaKm} km` : ''} {p.proximaData ? `prevista ${data(p.proximaData)}` : ''}</p>)}
        </Card>
      )}
      <Select className="mb-4 max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas</option>{['ABERTA', 'EM_ANDAMENTO', 'CONCLUIDA', 'CANCELADA'].map((s) => <option key={s}>{s}</option>)}</Select>
      <Tabela carregando={isLoading} linhas={r?.data} chave={(o) => o.id} colunas={[
        { titulo: 'Abertura', render: (o) => data(o.abertaEm) },
        { titulo: 'Moto', render: (o) => <MotoNome moto={o.moto} /> },
        { titulo: 'Tipo', render: (o) => rotulo(o.tipo) },
        { titulo: 'Descrição', render: (o) => o.descricao },
        { titulo: 'Custo', render: (o) => brl(o.custoCentavos) },
        { titulo: 'Status', render: (o) => <Status valor={o.status} /> },
        { titulo: '', render: (o) => podeGerir && ['ABERTA', 'EM_ANDAMENTO'].includes(o.status) && <Button size="sm" variant="outline" onClick={() => setConcluir(o)}>Concluir</Button> },
      ]} />
      <NovaOS aberto={nova} onFechar={() => setNova(false)} />
      <ConcluirOS os={concluir} onFechar={() => setConcluir(null)} />
    </>
  );
}

function NovaOS({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const motos = useGet<{ data: Array<{ id: string; chassi: string; modelo: string; status: string }> }>(aberto ? '/motos' : null, { pageSize: 100 });
  const [f, setF] = useState({ motoId: '', tipo: 'CORRETIVA', descricao: '', oficina: '' });
  const acao = useAcao(() => post('/manutencoes', { ...f, oficina: f.oficina || undefined }), { sucesso: 'OS aberta', onSucesso: onFechar });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Nova ordem de serviço">
      <div className="grid gap-3">
        <Field label="Moto"><Select value={f.motoId} onChange={(e) => setF({ ...f, motoId: e.target.value })}><option value="">Selecione</option>{motos.data?.data.map((m) => <option key={m.id} value={m.id}>{m.modelo} · {m.chassi} ({m.status})</option>)}</Select></Field>
        <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option>CORRETIVA</option><option>PREVENTIVA</option></Select></Field>
        <Field label="Descrição"><Textarea value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
        <Field label="Oficina"><Input value={f.oficina} onChange={(e) => setF({ ...f, oficina: e.target.value })} /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button disabled={!f.motoId || f.descricao.length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Abrir</Button></div>
    </Dialog>
  );
}

function ConcluirOS({ os, onFechar }: { os: OS | null; onFechar: () => void }) {
  const [f, setF] = useState({ custo: '', proximaKm: '', proximaData: '' });
  const acao = useAcao(() => patch(`/manutencoes/${os!.id}`, { status: 'CONCLUIDA', custoCentavos: reaisParaCentavos(f.custo || '0'), ...(f.proximaKm ? { proximaKm: Number(f.proximaKm) } : {}), ...(f.proximaData ? { proximaData: f.proximaData } : {}) }), { sucesso: 'OS concluída, moto liberada', onSucesso: onFechar });
  return (
    <Dialog aberto={!!os} onFechar={onFechar} titulo="Concluir OS">
      <div className="grid gap-3">
        <Field label="Custo total (R$)"><Input value={f.custo} onChange={(e) => setF({ ...f, custo: mascaraMoeda(e.target.value) })} placeholder="0,00" inputMode="numeric" /></Field>
        <Field label="Próxima preventiva (km)"><Input type="number" value={f.proximaKm} onChange={(e) => setF({ ...f, proximaKm: e.target.value })} /></Field>
        <Field label="Próxima preventiva (data)"><Input type="date" value={f.proximaData} onChange={(e) => setF({ ...f, proximaData: e.target.value })} /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Concluir</Button></div>
    </Dialog>
  );
}
