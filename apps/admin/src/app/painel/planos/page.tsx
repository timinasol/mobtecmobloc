'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, PageHeader, Select } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Badge } from '@/components/ui/primitives';
import { del, patch, post, useAcao, useGet } from '@/hooks/use-api';
import { brl, reaisParaCentavos } from '@/lib/utils';
import { mascaraMoeda, rotuloDuracaoPlano } from '@mobloc/shared';
import { rotulo } from '@/lib/rotulos';

interface Plano { id: string; nome: string; tipo: string; duracaoDias: number; duracaoHoras: number | null; valorCentavos: number; caucaoCentavos: number; franquiaKm: number | null; ativo: boolean; visivelCliente: boolean }
const DIAS: Record<string, number> = { DIARIO: 1, SEMANAL: 7, QUINZENAL: 15, MENSAL: 30, PERSONALIZADO: 10 };

export default function PlanosPage() {
  const { data, isLoading } = useGet<Plano[]>('/planos', { incluirInativos: true });
  const [editar, setEditar] = useState<Plano | 'novo' | null>(null);
  return (
    <>
      <PageHeader titulo="Planos e preços" descricao="Alterações de valores ficam registradas na auditoria" acoes={<Button onClick={() => setEditar('novo')}><Plus className="h-4 w-4" /> Novo plano</Button>} />
      <Tabela carregando={isLoading} linhas={data} chave={(p) => p.id} onClick={setEditar} colunas={[
        { titulo: 'Nome', render: (p) => p.nome },
        { titulo: 'Tipo', render: (p) => rotulo(p.tipo) },
        { titulo: 'Duração', render: (p) => rotuloDuracaoPlano(p) },
        { titulo: 'Valor', render: (p) => brl(p.valorCentavos) },
        { titulo: 'Caução', render: (p) => brl(p.caucaoCentavos) },
        { titulo: 'Franquia', render: (p) => (p.franquiaKm ? `${p.franquiaKm} km` : 'livre') },
        { titulo: 'Situação', render: (p) => <div className="flex flex-wrap gap-1"><Badge tom={p.ativo ? 'verde' : 'neutro'}>{p.ativo ? 'Ativo' : 'Inativo'}</Badge>{!p.visivelCliente && <Badge tom="neutro">Só equipe</Badge>}</div> },
      ]} />
      {editar && <PlanoDialog plano={editar === 'novo' ? null : editar} onFechar={() => setEditar(null)} />}
    </>
  );
}

function PlanoDialog({ plano, onFechar }: { plano: Plano | null; onFechar: () => void }) {
  const [f, setF] = useState({ nome: plano?.nome ?? '', tipo: plano?.tipo ?? 'SEMANAL', unidade: plano?.duracaoHoras ? 'horas' : 'dias', duracaoDias: String(plano?.duracaoHoras ?? plano?.duracaoDias ?? 7), valor: plano ? (plano.valorCentavos / 100).toFixed(2).replace('.', ',') : '', caucao: plano ? (plano.caucaoCentavos / 100).toFixed(2).replace('.', ',') : '', franquiaKm: plano?.franquiaKm ? String(plano.franquiaKm) : '', ativo: plano?.ativo ?? true, visivelCliente: plano?.visivelCliente ?? true });
  const qtd = Number(f.duracaoDias);
  const qtdValida = Number.isInteger(qtd) && qtd >= 1 && qtd <= (f.unidade === 'horas' ? 720 : 366);
  const body = () => ({ nome: f.nome, tipo: f.tipo, duracaoDias: f.unidade === 'horas' ? Math.max(1, Math.ceil(qtd / 24)) : qtd, duracaoHoras: f.unidade === 'horas' ? qtd : null, valorCentavos: reaisParaCentavos(f.valor), caucaoCentavos: reaisParaCentavos(f.caucao || '0'), franquiaKm: f.franquiaKm ? Number(f.franquiaKm) : null, ativo: f.ativo, visivelCliente: f.visivelCliente });
  const acao = useAcao(() => (plano ? patch(`/planos/${plano.id}`, body()) : post('/planos', body())), { sucesso: 'Plano salvo', onSucesso: onFechar });
  const [confirmar, setConfirmar] = useState(false);
  const excluir = useAcao(() => del(`/planos/${plano?.id}`), { sucesso: 'Plano excluído', onSucesso: onFechar });
  if (plano && confirmar) {
    return (
      <Dialog aberto onFechar={onFechar} titulo={`Excluir o plano ${plano.nome}?`}>
        <p className="text-sm text-muted">O plano some da lista e do app do cliente e não pode mais ser escolhido. Locações já abertas com ele continuam iguais. Se quiser só pausar, desmarque Ativo.</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setConfirmar(false)}>Voltar</Button><Button variant="danger" loading={excluir.isPending} onClick={() => excluir.mutate(undefined)}>Excluir plano</Button></div>
      </Dialog>
    );
  }
  return (
    <Dialog aberto onFechar={onFechar} titulo={plano ? 'Editar plano' : 'Novo plano'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" className="sm:col-span-2"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value, unidade: e.target.value === 'PERSONALIZADO' ? f.unidade : 'dias', duracaoDias: String(DIAS[e.target.value]) })}>{Object.keys(DIAS).map((t) => <option key={t} value={t}>{rotulo(t)}</option>)}</Select></Field>
        <Field label="Duração" erro={qtdValida ? undefined : f.unidade === 'horas' ? 'De 1 a 720 horas.' : 'De 1 a 366 dias.'} dica={f.tipo === 'PERSONALIZADO' ? 'Plano personalizado: em dias ou em horas.' : undefined}>
          <div className="flex gap-2">
            <Input type="number" min={1} value={f.duracaoDias} onChange={(e) => setF({ ...f, duracaoDias: e.target.value })} className="min-w-0 flex-1" aria-label="Quantidade" />
            <Select value={f.unidade} disabled={f.tipo !== 'PERSONALIZADO'} onChange={(e) => setF({ ...f, unidade: e.target.value })} className="w-28" aria-label="Unidade">
              <option value="dias">dias</option>
              <option value="horas">horas</option>
            </Select>
          </div>
        </Field>
        <Field label="Valor (R$)"><Input value={f.valor} onChange={(e) => setF({ ...f, valor: mascaraMoeda(e.target.value) })} placeholder="249,00" inputMode="numeric" /></Field>
        <Field label="Caução (R$)"><Input value={f.caucao} onChange={(e) => setF({ ...f, caucao: mascaraMoeda(e.target.value) })} placeholder="0,00" inputMode="numeric" /></Field>
        <Field label="Franquia (km, vazio = livre)"><Input type="number" value={f.franquiaKm} onChange={(e) => setF({ ...f, franquiaKm: e.target.value })} /></Field>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo</label>
        <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.visivelCliente} onChange={(e) => setF({ ...f, visivelCliente: e.target.checked })} /> <span>Mostrar na Área do cliente<span className="block text-xs text-muted">Desmarcado, só a equipe usa no balcão (ex.: parceria com hotel). O cliente não vê nem escolhe.</span></span></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {plano && <Button variant="ghost" className="text-red-600" onClick={() => setConfirmar(true)}><Trash2 className="h-4 w-4" aria-hidden /> Excluir plano</Button>}
        <div className="ml-auto flex gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button loading={acao.isPending} disabled={!f.nome || !f.valor || !qtdValida} onClick={() => acao.mutate(undefined)}>Salvar</Button></div>
      </div>
    </Dialog>
  );
}
