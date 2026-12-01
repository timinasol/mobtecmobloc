'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { LocacaoResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { post, useAcao, useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brl, data } from '@/lib/utils';

export default function LocacoesPage() {
  const router = useRouter();
  const { pode } = useAuth();
  const [f, setF] = useState({ status: '', statusPagamento: '', page: 1 });
  const [nova, setNova] = useState(false);
  const { data: r, isLoading } = useGet<Paginado<LocacaoResponse>>('/locacoes', f);
  return (
    <>
      <PageHeader titulo="Locações" descricao="Contratos, renovações e encerramentos" acoes={pode('ADMIN', 'OPERACAO', 'ATENDIMENTO') && <Button onClick={() => setNova(true)}><Plus className="h-4 w-4" /> Abrir locação</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })}>
          <option value="">Todos os status</option>
          {['PENDENTE_ASSINATURA', 'PENDENTE_VISTORIA', 'ATIVA', 'VENCIDA', 'ENCERRADA', 'CANCELADA'].map((s) => <option key={s}>{s}</option>)}
        </Select>
        <Select value={f.statusPagamento} onChange={(e) => setF({ ...f, statusPagamento: e.target.value, page: 1 })}>
          <option value="">Todos os pagamentos</option>
          {['PENDENTE', 'PAGO', 'ATRASADO'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      <Tabela carregando={isLoading} linhas={r?.data} chave={(l) => l.id} onClick={(l) => router.push(`/painel/locacoes/${l.id}`)} colunas={[
        { titulo: 'Cliente', render: (l) => l.cliente?.nome ?? '—' },
        { titulo: 'Moto', render: (l) => <>{l.moto?.modelo} <span className="font-mono text-xs text-muted">{l.moto?.chassi}</span></> },
        { titulo: 'Plano', render: (l) => <>{l.plano?.nome}{l.locacaoOrigemId && <span className="ml-1 text-xs text-brand-blue">renovação</span>}</> },
        { titulo: 'Período', render: (l) => `${data(l.dataInicio)} → ${data(l.dataFim)}` },
        { titulo: 'Valor', render: (l) => brl(l.valorCentavos) },
        { titulo: 'Status', render: (l) => <Status valor={l.status} /> },
        { titulo: 'Pagamento', render: (l) => <Status valor={l.statusPagamento} /> },
      ]} />
      <Paginacao meta={r?.meta} onPage={(page) => setF({ ...f, page })} />
      <NovaLocacao aberto={nova} onFechar={() => setNova(false)} />
    </>
  );
}

function NovaLocacao({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [buscaCliente, setBuscaCliente] = useState('');
  const [f, setF] = useState({ clienteId: '', motoId: '', planoId: '', metodoPagamento: 'PIX', observacoes: '' });
  const clientes = useGet<Paginado<{ id: string; nome: string; cpf: string | null; clienteProfile: { statusKyc: string } | null }>>(aberto ? '/clientes' : null, { busca: buscaCliente, statusKyc: 'APROVADO', pageSize: 20 });
  const motos = useGet<Paginado<{ id: string; chassi: string; modelo: string; cor: string }>>(aberto ? '/motos' : null, { status: 'DISPONIVEL', pageSize: 100 });
  const planos = useGet<Array<{ id: string; nome: string; valorCentavos: number; caucaoCentavos: number; duracaoDias: number }>>(aberto ? '/planos' : null);
  const criar = useAcao(() => post<{ id: string }>('/locacoes', { ...f, observacoes: f.observacoes || undefined }), {
    sucesso: 'Locação aberta — contrato gerado e moto reservada',
    onSucesso: (r) => { onFechar(); router.push(`/painel/locacoes/${r.id}`); },
  });
  const plano = planos.data?.find((p) => p.id === f.planoId);
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Abrir locação" largura="max-w-2xl">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); criar.mutate(undefined); }}>
        <Field label="Cliente (somente KYC aprovado)">
          <Input placeholder="Buscar por nome ou CPF" value={buscaCliente} onChange={(e) => setBuscaCliente(e.target.value)} />
          <Select value={f.clienteId} onChange={(e) => setF({ ...f, clienteId: e.target.value })} required>
            <option value="">Selecione</option>
            {clientes.data?.data.map((c) => <option key={c.id} value={c.id}>{c.nome} · {c.cpf}</option>)}
          </Select>
        </Field>
        <Field label="Moto disponível (com rastreador online)">
          <Select value={f.motoId} onChange={(e) => setF({ ...f, motoId: e.target.value })} required>
            <option value="">Selecione</option>
            {motos.data?.data.map((m) => <option key={m.id} value={m.id}>{m.modelo} · {m.cor} · {m.chassi}</option>)}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plano">
            <Select value={f.planoId} onChange={(e) => setF({ ...f, planoId: e.target.value })} required>
              <option value="">Selecione</option>
              {planos.data?.map((p) => <option key={p.id} value={p.id}>{p.nome} · {brl(p.valorCentavos)}</option>)}
            </Select>
          </Field>
          <Field label="Forma de pagamento">
            <Select value={f.metodoPagamento} onChange={(e) => setF({ ...f, metodoPagamento: e.target.value })}>
              {['PIX', 'CARTAO', 'BOLETO', 'DINHEIRO'].map((m) => <option key={m}>{m}</option>)}
            </Select>
          </Field>
        </div>
        {plano && <p className="rounded-lg bg-bg p-3 text-sm">1º pagamento: <strong>{brl(plano.valorCentavos + plano.caucaoCentavos)}</strong> ({brl(plano.valorCentavos)} + caução {brl(plano.caucaoCentavos)}) · {plano.duracaoDias} dia(s)</p>}
        <Field label="Observações"><Textarea value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onFechar}>Cancelar</Button><Button loading={criar.isPending}>Abrir locação</Button></div>
      </form>
    </Dialog>
  );
}
