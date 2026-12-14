'use client';
import { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { CobrarDialog } from '@/components/cobrar';
import { SeletorCliente } from '@/components/seletor-cliente';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, PageHeader, Select } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { post, useAcao, useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brl, dataHora } from '@/lib/utils';

interface Reserva { id: string; status: string; expiraEm: string; cliente: { nome: string; telefone: string | null }; moto: { chassi: string; modelo: string; cor: string }; pagamentos: Array<{ id: string; status: string; valorCentavos: number }> }

export default function ReservasPage() {
  const { tem } = useAuth();
  const [status, setStatus] = useState('');
  const [nova, setNova] = useState(false);
  const [cobrar, setCobrar] = useState<string | null>(null);
  const { data, isLoading } = useGet<Reserva[]>('/reservas', { status });
  const converter = useAcao((id: string) => post(`/reservas/${id}/converter`), { sucesso: 'Reserva convertida em locação' });
  const cancelar = useAcao((id: string) => post(`/reservas/${id}/cancelar`, { motivo: 'Cancelada pela equipe' }), { sucesso: 'Reserva cancelada' });
  const operar = tem('reservas.operar');
  const podeCobrar = tem('pagamentos.cobrar');
  return (
    <>
      <PageHeader
        titulo="Reservas"
        descricao="A moto fica reservada 30 minutos aguardando o pagamento. Paga, a reserva é confirmada e expira sozinha se não virar locação."
        acoes={operar && <Button className="min-h-11" onClick={() => setNova(true)}><CalendarPlus className="h-4 w-4" aria-hidden /> Nova reserva</Button>}
      />
      <Select className="mb-4 max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrar por status">
        <option value="">Todas</option>
        {['AGUARDANDO_PAGAMENTO', 'CONFIRMADA', 'CONVERTIDA', 'EXPIRADA', 'CANCELADA'].map((s) => <option key={s}>{s}</option>)}
      </Select>
      <Tabela carregando={isLoading} linhas={data} chave={(r) => r.id} colunas={[
        { titulo: 'Cliente', render: (r) => <>{r.cliente.nome}<br /><span className="text-xs text-muted">{r.cliente.telefone}</span></> },
        { titulo: 'Moto', render: (r) => `${r.moto.modelo} · ${r.moto.cor}` },
        { titulo: 'Pagamento', render: (r) => r.pagamentos[0] ? <><Status valor={r.pagamentos[0].status} /> {brl(r.pagamentos[0].valorCentavos)}</> : '—' },
        { titulo: 'Status', render: (r) => <Status valor={r.status} /> },
        { titulo: 'Expira', render: (r) => dataHora(r.expiraEm) },
        { titulo: '', render: (r) => (operar || podeCobrar) && (
          <div className="flex gap-2">
            {podeCobrar && r.status === 'AGUARDANDO_PAGAMENTO' && r.pagamentos[0] && <Button size="sm" variant="outline" onClick={() => setCobrar(r.pagamentos[0]!.id)}>Gerar cobrança</Button>}
            {operar && r.status === 'CONFIRMADA' && <Button size="sm" onClick={() => converter.mutate(r.id)}>Converter</Button>}
            {operar && ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'].includes(r.status) && <Button size="sm" variant="ghost" onClick={() => cancelar.mutate(r.id)}>Cancelar</Button>}
          </div>
        ) },
      ]} />
      <NovaReserva aberto={nova} onFechar={() => setNova(false)} podeCobrar={podeCobrar} onCriada={(pagamentoId) => { setNova(false); if (podeCobrar) setCobrar(pagamentoId); }} />
      <CobrarDialog pagamentoId={cobrar} onFechar={() => setCobrar(null)} />
    </>
  );
}

function NovaReserva({ aberto, onFechar, onCriada, podeCobrar }: { aberto: boolean; onFechar: () => void; onCriada: (pagamentoId: string) => void; podeCobrar: boolean }) {
  const [f, setF] = useState({ clienteId: '', motoId: '', planoId: '' });
  const motos = useGet<Paginado<{ id: string; chassi: string; modelo: string; cor: string; nome: string | null }>>(aberto ? '/motos' : null, { status: 'DISPONIVEL', pageSize: 100 });
  const planos = useGet<Array<{ id: string; nome: string; valorCentavos: number; caucaoCentavos: number; duracaoDias: number }>>(aberto ? '/planos' : null);
  const fechar = () => { setF({ clienteId: '', motoId: '', planoId: '' }); onFechar(); };
  const criar = useAcao(() => post<{ id: string; pagamento: { id: string } }>('/reservas', f), {
    sucesso: podeCobrar ? 'Moto reservada por 30 minutos. Gere a cobrança para o cliente pagar.' : 'Moto reservada por 30 minutos. Peça ao financeiro ou ao atendimento para gerar a cobrança.',
    onSucesso: (r) => { setF({ clienteId: '', motoId: '', planoId: '' }); onCriada(r.pagamento.id); },
  });
  const plano = planos.data?.find((p) => p.id === f.planoId);
  return (
    <Dialog aberto={aberto} onFechar={fechar} titulo="Nova reserva" largura="max-w-2xl">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); criar.mutate(undefined); }}>
        <SeletorCliente ativo={aberto} valor={f.clienteId} onChange={(clienteId) => setF({ ...f, clienteId })} />
        <Field label="Moto disponível" obrigatorio dica="Só reserva moto com rastreador online.">
          <Select value={f.motoId} onChange={(e) => setF({ ...f, motoId: e.target.value })} required className="h-11">
            <option value="">Selecione</option>
            {motos.data?.data.map((m) => <option key={m.id} value={m.id}>{m.nome ? `${m.nome} · ${m.cor}` : `${m.modelo} · ${m.cor}`} · {m.chassi}</option>)}
          </Select>
        </Field>
        <Field label="Plano" obrigatorio>
          <Select value={f.planoId} onChange={(e) => setF({ ...f, planoId: e.target.value })} required className="h-11">
            <option value="">Selecione</option>
            {planos.data?.map((p) => <option key={p.id} value={p.id}>{p.nome} · {brl(p.valorCentavos)}</option>)}
          </Select>
        </Field>
        {plano && <p className="rounded-lg bg-bg p-3 text-sm">Para confirmar: <strong>{brl(plano.valorCentavos + plano.caucaoCentavos)}</strong> ({brl(plano.valorCentavos)} + caução {brl(plano.caucaoCentavos)}). Esse pagamento é aproveitado quando a reserva vira locação.</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={fechar}>Cancelar</Button>
          <Button className="min-h-11" loading={criar.isPending} disabled={!f.clienteId || !f.motoId || !f.planoId}>Reservar moto</Button>
        </div>
      </form>
    </Dialog>
  );
}
