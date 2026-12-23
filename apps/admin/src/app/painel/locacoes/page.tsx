'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { rotuloDuracaoPlano, type LocacaoResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { MotoNome, SeletorMoto } from '@/components/moto';
import { Dialog } from '@/components/ui/dialog';
import { Field, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { ExcluirSelecionados, useSelecaoLote } from '@/components/excluir-lote';
import { SeletorCliente } from '@/components/seletor-cliente';
import { Status } from '@/components/status';
import { post, useAcao, useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brl, data } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

export default function LocacoesPage() {
  const router = useRouter();
  const { tem } = useAuth();
  const [f, setF] = useState({ status: '', statusPagamento: '', page: 1 });
  const [nova, setNova] = useState(false);
  const { data: r, isLoading } = useGet<Paginado<LocacaoResponse>>('/locacoes', f);
  const podeExcluir = tem('locacoes.excluir');
  const sel = useSelecaoLote(r?.data, (l) => l.id, (l) => [l.cliente?.nome, l.moto?.nome || l.moto?.modelo, `${data(l.dataInicio)} → ${data(l.dataFim)}`].filter(Boolean).join(' · '));
  return (
    <>
      <PageHeader titulo="Locações" descricao="Contratos, renovações e encerramentos" acoes={tem('locacoes.operar') && <Button onClick={() => setNova(true)}><Plus className="h-4 w-4" /> Abrir locação</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })}>
          <option value="">Todos os status</option>
          {['PENDENTE_ASSINATURA', 'PENDENTE_VISTORIA', 'AGUARDANDO_CHECKIN', 'PENDENTE_PAGAMENTO', 'ATIVA', 'VENCIDA', 'ENCERRADA', 'CANCELADA'].map((s) => <option key={s}>{s}</option>)}
        </Select>
        <Select value={f.statusPagamento} onChange={(e) => setF({ ...f, statusPagamento: e.target.value, page: 1 })}>
          <option value="">Todos os pagamentos</option>
          {['PENDENTE', 'PAGO', 'ATRASADO'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      <Tabela carregando={isLoading} linhas={r?.data} chave={(l) => l.id} selecao={podeExcluir ? sel.selecao : undefined} onClick={(l) => router.push(`/painel/locacoes/${l.id}`)} colunas={[
        { titulo: 'Cliente', render: (l) => l.cliente?.nome ?? '—' },
        { titulo: 'Moto', render: (l) => <MotoNome moto={l.moto} /> },
        { titulo: 'Plano', render: (l) => <>{l.plano?.nome}{l.locacaoOrigemId && <span className="ml-1 text-xs text-brand-blue">renovação</span>}</> },
        { titulo: 'Período', render: (l) => `${data(l.dataInicio)} → ${data(l.dataFim)}` },
        { titulo: 'Valor', render: (l) => brl(l.valorCentavos) },
        { titulo: 'Status', render: (l) => <Status valor={l.status} /> },
        { titulo: 'Pagamento', render: (l) => <Status valor={l.statusPagamento} /> },
      ]} />
      <Paginacao meta={r?.meta} onPage={(page) => setF({ ...f, page })} />
      <NovaLocacao aberto={nova} onFechar={() => setNova(false)} />
      {podeExcluir && (
        <ExcluirSelecionados caminho="/locacoes" marcados={sel.marcados} definir={sel.definir} nome={sel.nome} entidade={['locação', 'locações', 'a']} invalidar={['/locacoes', '/motos']}
          regra="As que ainda não começaram são canceladas antes (a moto volta para a frota). Com a moto na rua (ativa ou vencida) ou com renovações, a locação fica. Pagamentos recebidos continuam no financeiro." />
      )}
    </>
  );
}

function NovaLocacao({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ clienteId: '', motoId: '', planoId: '', metodoPagamento: 'PIX', observacoes: '' });
  const planos = useGet<Array<{ id: string; nome: string; valorCentavos: number; caucaoCentavos: number; duracaoDias: number; duracaoHoras: number | null }>>(aberto ? '/planos' : null);
  const criar = useAcao(() => post<{ id: string }>('/locacoes', { ...f, observacoes: f.observacoes || undefined }), {
    sucesso: 'Locação aberta — contrato gerado e moto reservada',
    onSucesso: (r) => { onFechar(); router.push(`/painel/locacoes/${r.id}`); },
  });
  const plano = planos.data?.find((p) => p.id === f.planoId);
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Abrir locação" largura="max-w-2xl">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); criar.mutate(undefined); }}>
        <SeletorCliente ativo={aberto} valor={f.clienteId} onChange={(clienteId) => setF({ ...f, clienteId })} />
        <SeletorMoto ativo={aberto} valor={f.motoId} onChange={(motoId) => setF({ ...f, motoId })} rotulo="Moto disponível (com rastreador online)" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plano">
            <Select value={f.planoId} onChange={(e) => setF({ ...f, planoId: e.target.value })} required>
              <option value="">Selecione</option>
              {planos.data?.map((p) => <option key={p.id} value={p.id}>{p.nome} · {brl(p.valorCentavos)}</option>)}
            </Select>
          </Field>
          <Field label="Forma de pagamento">
            <Select value={f.metodoPagamento} onChange={(e) => setF({ ...f, metodoPagamento: e.target.value })}>
              {['DINHEIRO', 'PIX', 'CARTAO'].map((m) => <option key={m} value={m}>{rotulo(m)}</option>)}
            </Select>
          </Field>
        </div>
        {plano && <p className="rounded-lg bg-bg p-3 text-sm">1º pagamento: <strong>{brl(plano.valorCentavos + plano.caucaoCentavos)}</strong> ({brl(plano.valorCentavos)} + caução {brl(plano.caucaoCentavos)}) · {rotuloDuracaoPlano(plano)}</p>}
        <Field label="Observações"><Textarea value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onFechar}>Cancelar</Button><Button loading={criar.isPending} disabled={!f.clienteId || !f.motoId || !f.planoId}>Abrir locação</Button></div>
      </form>
    </Dialog>
  );
}
