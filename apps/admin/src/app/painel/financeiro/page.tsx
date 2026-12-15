'use client';
import { useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Kpi, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { CobrarDialog } from '@/components/cobrar';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { baixar } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brl, data, dataHora, reaisParaCentavos } from '@/lib/utils';
import { mascaraMoeda } from '@mobloc/shared';
import { rotulo } from '@/lib/rotulos';

interface Pag { id: string; tipo: string; status: string; metodo: string | null; valorCentavos: number; vencimento: string; pagoEm: string | null; descricao: string | null; locacao: { id: string; cliente: { id: string; nome: string }; moto: { chassi: string } } | null; reserva?: { id: string; cliente: { id: string; nome: string }; moto: { chassi: string } } | null }
interface Lista { data: Pag[]; meta: { page: number; pageSize: number; total: number; totalPages: number }; totais: Record<string, number> }

export default function FinanceiroPage() {
  const { tem } = useAuth();
  const [f, setF] = useState({ status: '', tipo: '', page: 1 });
  const { data: r, isLoading } = useGet<Lista>('/pagamentos', f);
  const [cobrar, setCobrar] = useState<string | null>(null);
  const [baixa, setBaixa] = useState<Pag | null>(null);
  const [estorno, setEstorno] = useState<Pag | null>(null);
  const conciliar = useAcao(() => post<{ verificados: number; confirmados: number }>('/pagamentos/conciliar'), { sucesso: 'Conciliação concluída' });
  const fin = tem('pagamentos.gerenciar');
  return (
    <>
      <PageHeader titulo="Financeiro" descricao="Faturas, cobranças no gateway (Pagar.me), baixas e estornos" acoes={fin && (
        <>
          <Button variant="outline" loading={conciliar.isPending} onClick={() => conciliar.mutate(undefined)}><RefreshCw className="h-4 w-4" /> Conciliar</Button>
          <Button variant="outline" onClick={() => baixar('/pagamentos/exportar', 'recebiveis.csv', { status: f.status || undefined })}><Download className="h-4 w-4" /> Exportar CSV (ERP)</Button>
        </>
      )} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Kpi titulo="Pago (filtro)" valor={brl(r?.totais.PAGO)} tom="verde" />
        <Kpi titulo="Pendente" valor={brl(r?.totais.PENDENTE)} tom="amarelo" />
        <Kpi titulo="Atrasado" valor={brl(r?.totais.ATRASADO)} tom="vermelho" />
        <Kpi titulo="Estornado" valor={brl(r?.totais.ESTORNADO)} />
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })}><option value="">Todos os status</option>{['PENDENTE', 'ATRASADO', 'PAGO', 'ESTORNADO', 'CANCELADO'].map((s) => <option key={s}>{s}</option>)}</Select>
        <Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value, page: 1 })}><option value="">Todos os tipos</option>{['LOCACAO', 'RENOVACAO', 'CAUCAO', 'MULTA', 'AVARIA', 'OUTRO'].map((s) => <option key={s}>{s}</option>)}</Select>
      </div>
      <Tabela carregando={isLoading} linhas={r?.data} chave={(p) => p.id} colunas={[
        { titulo: 'Cliente', render: (p) => (p.locacao ?? p.reserva)?.cliente.nome ?? '—' },
        { titulo: 'Tipo', render: (p) => <span className="text-xs">{rotulo(p.tipo)}<br /><span className="text-muted">{p.descricao}</span></span> },
        { titulo: 'Vencimento', render: (p) => data(p.vencimento) },
        { titulo: 'Valor', render: (p) => brl(p.valorCentavos) },
        { titulo: 'Método', render: (p) => p.metodo ? rotulo(p.metodo) : '—' },
        { titulo: 'Status', render: (p) => <Status valor={p.status} /> },
        { titulo: 'Pago em', render: (p) => dataHora(p.pagoEm) },
        { titulo: '', render: (p) => (
          <div className="flex gap-1">
            {['PENDENTE', 'ATRASADO'].includes(p.status) && <Button size="sm" variant="outline" onClick={() => setCobrar(p.id)}>Cobrar</Button>}
            {fin && ['PENDENTE', 'ATRASADO'].includes(p.status) && <Button size="sm" variant="ghost" onClick={() => setBaixa(p)}>Baixa</Button>}
            {fin && ['PAGO', 'PENDENTE', 'ATRASADO'].includes(p.status) && <Button size="sm" variant="ghost" onClick={() => setEstorno(p)}>{p.status === 'PAGO' ? 'Estornar' : 'Cancelar'}</Button>}
          </div>
        ) },
      ]} />
      <Paginacao meta={r?.meta} onPage={(page) => setF({ ...f, page })} />
      <CobrarDialog pagamentoId={cobrar} onFechar={() => setCobrar(null)} />
      <BaixaDialog pag={baixa} onFechar={() => setBaixa(null)} />
      <EstornoDialog pag={estorno} onFechar={() => setEstorno(null)} />
    </>
  );
}

function BaixaDialog({ pag, onFechar }: { pag: Pag | null; onFechar: () => void }) {
  const [f, setF] = useState({ metodo: 'DINHEIRO', valor: '', observacao: '' });
  const acao = useAcao(() => post(`/pagamentos/${pag!.id}/baixa-manual`, { metodo: f.metodo, observacao: f.observacao, ...(f.valor ? { valorPagoCentavos: reaisParaCentavos(f.valor) } : {}) }), { sucesso: 'Baixa registrada (desbloqueio automático se aplicável)', onSucesso: onFechar });
  return (
    <Dialog aberto={!!pag} onFechar={onFechar} titulo={`Baixa manual · ${brl(pag?.valorCentavos)}`}>
      <div className="grid gap-3">
        <Field label="Método"><Select value={f.metodo} onChange={(e) => setF({ ...f, metodo: e.target.value })}>{['DINHEIRO', 'PIX', 'CARTAO', 'BOLETO'].map((m) => <option key={m} value={m}>{rotulo(m)}</option>)}</Select></Field>
        <Field label="Valor recebido (opcional)"><Input placeholder="0,00" value={f.valor} onChange={(e) => setF({ ...f, valor: mascaraMoeda(e.target.value) })} inputMode="numeric" /></Field>
        <Field label="Observação (auditada)"><Textarea value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button disabled={f.observacao.length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Confirmar baixa</Button></div>
    </Dialog>
  );
}

function EstornoDialog({ pag, onFechar }: { pag: Pag | null; onFechar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const acao = useAcao(() => post(`/pagamentos/${pag!.id}/estorno`, { motivo }), { sucesso: 'Operação concluída', onSucesso: onFechar });
  return (
    <Dialog aberto={!!pag} onFechar={onFechar} titulo={pag?.status === 'PAGO' ? 'Estornar pagamento' : 'Cancelar cobrança'}>
      <Field label="Motivo (auditado)"><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Voltar</Button><Button variant="danger" disabled={motivo.length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Confirmar</Button></div>
    </Dialog>
  );
}
