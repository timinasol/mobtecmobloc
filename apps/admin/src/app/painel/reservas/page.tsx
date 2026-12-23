'use client';
import { useEffect, useState } from 'react';
import { CalendarPlus, Smartphone } from 'lucide-react';
import { CobrarDialog } from '@/components/cobrar';
import { SeletorCliente } from '@/components/seletor-cliente';
import { Button } from '@/components/ui/button';
import { MotoNome, SeletorMoto } from '@/components/moto';
import { Dialog } from '@/components/ui/dialog';
import { Field, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { ExcluirSelecionados, useSelecaoLote } from '@/components/excluir-lote';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { useAuth } from '@/lib/auth';
import { brl, dataHora } from '@/lib/utils';

interface Reserva { id: string; status: string; expiraEm: string; peloApp?: boolean; cliente: { nome: string; telefone: string | null }; moto: { chassi: string; modelo: string; cor: string }; pagamentos: Array<{ id: string; status: string; valorCentavos: number }> }

export default function ReservasPage() {
  const { tem } = useAuth();
  const [status, setStatus] = useState('');
  const [nova, setNova] = useState(false);
  const [cobrar, setCobrar] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState<Reserva | null>(null);
  const { data, isLoading } = useGet<Reserva[]>('/reservas', { status });
  const converter = useAcao((id: string) => post(`/reservas/${id}/converter`), { sucesso: 'Reserva convertida em locação' });
  const operar = tem('reservas.operar');
  const podeCobrar = tem('pagamentos.cobrar');
  const podeExcluir = tem('reservas.excluir');
  const sel = useSelecaoLote(data, (r) => r.id, (r) => `${r.cliente.nome} · ${[r.moto.modelo, r.moto.cor].filter(Boolean).join(' ')} · ${dataHora(r.expiraEm)}`);
  return (
    <>
      <PageHeader
        titulo="Reservas"
        descricao="Reservas do balcão esperam o pagamento por 30 minutos. Reservas pelo app têm o prazo de retirada contando: passou do prazo, a moto volta para a frota."
        acoes={operar && <Button className="min-h-11" onClick={() => setNova(true)}><CalendarPlus className="h-4 w-4" aria-hidden /> Nova reserva</Button>}
      />
      <Select className="mb-4 max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrar por status">
        <option value="">Todas</option>
        {['AGUARDANDO_PAGAMENTO', 'CONFIRMADA', 'CONVERTIDA', 'EXPIRADA', 'CANCELADA'].map((s) => <option key={s}>{s}</option>)}
      </Select>
      <Tabela carregando={isLoading} linhas={data} chave={(r) => r.id} selecao={podeExcluir ? sel.selecao : undefined} colunas={[
        { titulo: 'Cliente', render: (r) => <>{r.cliente.nome}{r.peloApp && <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-brand-blue"><Smartphone className="h-3 w-3" aria-hidden /> App</span>}<br /><span className="text-xs text-muted">{r.cliente.telefone}</span></> },
        { titulo: 'Moto', render: (r) => <MotoNome moto={r.moto} /> },
        { titulo: 'Pagamento', render: (r) => r.pagamentos[0] ? <><Status valor={r.pagamentos[0].status} /> {brl(r.pagamentos[0].valorCentavos)}</> : '—' },
        { titulo: 'Status', render: (r) => <Status valor={r.status} /> },
        { titulo: 'Retirar até', render: (r) => <PrazoReserva reserva={r} /> },
        { titulo: '', render: (r) => (operar || podeCobrar) && (
          <div className="flex gap-2">
            {podeCobrar && r.status === 'AGUARDANDO_PAGAMENTO' && r.pagamentos[0] && <Button size="sm" variant="outline" onClick={() => setCobrar(r.pagamentos[0]!.id)}>Gerar cobrança</Button>}
            {operar && r.status === 'CONFIRMADA' && <Button size="sm" onClick={() => converter.mutate(r.id)}>Converter</Button>}
            {operar && ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'].includes(r.status) && <Button size="sm" variant="ghost" onClick={() => setCancelando(r)}>Cancelar</Button>}
          </div>
        ) },
      ]} />
      <NovaReserva aberto={nova} onFechar={() => setNova(false)} podeCobrar={podeCobrar} onCriada={(pagamentoId) => { setNova(false); if (podeCobrar) setCobrar(pagamentoId); }} />
      <CobrarDialog pagamentoId={cobrar} onFechar={() => setCobrar(null)} />
      <CancelarReserva reserva={cancelando} onFechar={() => setCancelando(null)} />
      {podeExcluir && (
        <ExcluirSelecionados caminho="/reservas" marcados={sel.marcados} definir={sel.definir} nome={sel.nome} entidade={['reserva', 'reservas', 'a']} invalidar={['/reservas', '/motos']}
          regra="Aguardando pagamento: é cancelada (a moto volta para a frota) e excluída. Expiradas, canceladas e convertidas: excluídas. Paga e ainda valendo fica: cancele pela reserva para tratar o estorno." />
      )}
    </>
  );
}

function NovaReserva({ aberto, onFechar, onCriada, podeCobrar }: { aberto: boolean; onFechar: () => void; onCriada: (pagamentoId: string) => void; podeCobrar: boolean }) {
  const [f, setF] = useState({ clienteId: '', motoId: '', planoId: '' });
  const planos = useGet<Array<{ id: string; nome: string; valorCentavos: number; caucaoCentavos: number; duracaoDias: number; duracaoHoras: number | null }>>(aberto ? '/planos' : null);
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
        <SeletorMoto ativo={aberto} valor={f.motoId} onChange={(motoId) => setF({ ...f, motoId })} rotulo="Moto disponível (com rastreador online)" />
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

function CancelarReserva({ reserva, onFechar }: { reserva: Reserva | null; onFechar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [tocado, setTocado] = useState(false);
  const fechar = () => { setMotivo(''); setTocado(false); onFechar(); };
  const acao = useAcao(() => post(`/reservas/${reserva!.id}/cancelar`, { motivo: motivo.trim() }), { sucesso: 'Reserva cancelada e moto liberada', onSucesso: fechar });
  const pago = reserva?.pagamentos.find((p) => p.status === 'PAGO');
  const curto = motivo.trim().length < 3;
  return (
    <Dialog aberto={!!reserva} onFechar={fechar} titulo={reserva ? `Cancelar reserva de ${reserva.cliente.nome}?` : 'Cancelar reserva'}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setTocado(true); if (!curto) acao.mutate(undefined); }}>
        <p className="text-sm">A moto {reserva?.moto.modelo} · {reserva?.moto.cor} volta a ficar disponível.</p>
        <Field label="Motivo" obrigatorio dica="Fica registrado na auditoria." erro={tocado && curto ? 'Escreva o motivo com pelo menos 3 letras.' : undefined}>
          <Textarea value={motivo} onChange={(e) => { setMotivo(e.target.value); setTocado(false); }} onBlur={() => setTocado(true)} rows={3} />
        </Field>
        <p className="rounded-lg bg-bg p-3 text-sm">
          {pago
            ? <>O pagamento de <strong>{brl(pago.valorCentavos)}</strong> já foi recebido e continua no Financeiro para estorno ou crédito.</>
            : 'A cobrança desta reserva não foi paga e sai do Financeiro.'}
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11" onClick={fechar}>Voltar</Button>
          <Button variant="danger" className="min-h-11" loading={acao.isPending}>Cancelar reserva</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Prazo da reserva: contagem em minutos enquanto está em aberto (vermelho nos últimos 10). */
function PrazoReserva({ reserva }: { reserva: Reserva }) {
  const [agora, setAgora] = useState(() => Date.now());
  const aberta = ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'].includes(reserva.status);
  useEffect(() => {
    if (!aberta) return;
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [aberta]);
  if (!aberta) return <span className="text-muted">{dataHora(reserva.expiraEm)}</span>;
  const min = Math.ceil((new Date(reserva.expiraEm).getTime() - agora) / 60_000);
  return (
    <span>
      {dataHora(reserva.expiraEm)}
      <span className={`block text-xs font-medium ${min <= 10 ? 'text-danger' : 'text-muted'}`}>{min > 0 ? (min >= 120 ? `faltam ${Math.floor(min / 60)} h` : `faltam ${min} min`) : 'expirando'}</span>
    </span>
  );
}
