'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MotoNome } from '@/components/moto';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { patch, post, useAcao, useGet } from '@/hooks/use-api';
import { brl, dataHora, reaisParaCentavos } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';
import { useAuth } from '@/lib/auth';

interface Sinistro { id: string; tipo: string; status: string; descricao: string; boletimOcorrencia: string | null; impactoCentavos: number; ocorridoEm: string; moto: { nome: string; cor: string; chassi: string; modelo: string }; locacao: { cliente: { nome: string } } | null }

export default function SinistrosPage() {
  const { data, isLoading } = useGet<Sinistro[]>('/sinistros');
  const { tem } = useAuth();
  const podeGerir = tem('sinistros.gerenciar');
  const [novo, setNovo] = useState(false);
  const encerrar = useAcao((s: { id: string; impacto: string }) => patch(`/sinistros/${s.id}`, { status: 'ENCERRADO', impactoCentavos: reaisParaCentavos(s.impacto || '0') }), { sucesso: 'Sinistro encerrado' });
  return (
    <>
      <PageHeader titulo="Sinistros e ocorrências" descricao="Roubo, furto ou acidente: a moto fica marcada como sinistrada" acoes={podeGerir && <Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Registrar</Button>} />
      <Tabela carregando={isLoading} linhas={data} chave={(s) => s.id} colunas={[
        { titulo: 'Ocorrido', render: (s) => dataHora(s.ocorridoEm) },
        { titulo: 'Tipo', render: (s) => rotulo(s.tipo) },
        { titulo: 'Moto', render: (s) => <MotoNome moto={s.moto} /> },
        { titulo: 'Cliente', render: (s) => s.locacao?.cliente.nome ?? '—' },
        { titulo: 'B.O.', render: (s) => s.boletimOcorrencia ?? '—' },
        { titulo: 'Impacto', render: (s) => brl(s.impactoCentavos) },
        { titulo: 'Status', render: (s) => <Status valor={s.status} /> },
        { titulo: '', render: (s) => podeGerir && s.status !== 'ENCERRADO' && <Button size="sm" variant="outline" onClick={() => { const impacto = window.prompt('Impacto financeiro (R$)', '0,00'); if (impacto !== null) encerrar.mutate({ id: s.id, impacto }); }}>Encerrar</Button> },
      ]} />
      <NovoSinistro aberto={novo} onFechar={() => setNovo(false)} />
    </>
  );
}

function NovoSinistro({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const motos = useGet<{ data: Array<{ id: string; chassi: string; modelo: string }> }>(aberto ? '/motos' : null, { pageSize: 100 });
  const [f, setF] = useState({ motoId: '', tipo: 'FURTO', descricao: '', boletimOcorrencia: '', ocorridoEm: new Date().toISOString().slice(0, 16) });
  const acao = useAcao(() => post('/sinistros', { ...f, boletimOcorrencia: f.boletimOcorrencia || undefined, ocorridoEm: new Date(f.ocorridoEm).toISOString() }), { sucesso: 'Sinistro registrado', onSucesso: onFechar });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Registrar sinistro">
      <div className="grid gap-3">
        <Field label="Moto"><Select value={f.motoId} onChange={(e) => setF({ ...f, motoId: e.target.value })}><option value="">Selecione</option>{motos.data?.data.map((m) => <option key={m.id} value={m.id}>{m.modelo} · {m.chassi}</option>)}</Select></Field>
        <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{['ROUBO', 'FURTO', 'ACIDENTE', 'INCENDIO', 'OUTRO'].map((t) => <option key={t} value={t}>{rotulo(t)}</option>)}</Select></Field>
        <Field label="Quando"><Input type="datetime-local" value={f.ocorridoEm} onChange={(e) => setF({ ...f, ocorridoEm: e.target.value })} /></Field>
        <Field label="Nº do B.O."><Input value={f.boletimOcorrencia} onChange={(e) => setF({ ...f, boletimOcorrencia: e.target.value })} /></Field>
        <Field label="Descrição"><Textarea value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button disabled={!f.motoId || f.descricao.length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Registrar</Button></div>
    </Dialog>
  );
}
