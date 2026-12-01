'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PageHeader, Select } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { brl, dataHora } from '@/lib/utils';

interface Reserva { id: string; status: string; expiraEm: string; cliente: { nome: string; telefone: string | null }; moto: { chassi: string; modelo: string; cor: string }; pagamentos: Array<{ status: string; valorCentavos: number }> }

export default function ReservasPage() {
  const [status, setStatus] = useState('');
  const { data, isLoading } = useGet<Reserva[]>('/reservas', { status });
  const converter = useAcao((id: string) => post(`/reservas/${id}/converter`), { sucesso: 'Reserva convertida em locação' });
  const cancelar = useAcao((id: string) => post(`/reservas/${id}/cancelar`, { motivo: 'Cancelada pela equipe' }), { sucesso: 'Reserva cancelada' });
  return (
    <>
      <PageHeader titulo="Reservas" descricao="Moto fica RESERVADA após o pagamento e expira automaticamente" />
      <Select className="mb-4 max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">Todas</option>
        {['AGUARDANDO_PAGAMENTO', 'CONFIRMADA', 'CONVERTIDA', 'EXPIRADA', 'CANCELADA'].map((s) => <option key={s}>{s}</option>)}
      </Select>
      <Tabela carregando={isLoading} linhas={data} chave={(r) => r.id} colunas={[
        { titulo: 'Cliente', render: (r) => <>{r.cliente.nome}<br /><span className="text-xs text-muted">{r.cliente.telefone}</span></> },
        { titulo: 'Moto', render: (r) => `${r.moto.modelo} · ${r.moto.cor}` },
        { titulo: 'Pagamento', render: (r) => r.pagamentos[0] ? <><Status valor={r.pagamentos[0].status} /> {brl(r.pagamentos[0].valorCentavos)}</> : '—' },
        { titulo: 'Status', render: (r) => <Status valor={r.status} /> },
        { titulo: 'Expira', render: (r) => dataHora(r.expiraEm) },
        { titulo: '', render: (r) => (
          <div className="flex gap-2">
            {r.status === 'CONFIRMADA' && <Button size="sm" onClick={() => converter.mutate(r.id)}>Converter</Button>}
            {['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'].includes(r.status) && <Button size="sm" variant="ghost" onClick={() => cancelar.mutate(r.id)}>Cancelar</Button>}
          </div>
        ) },
      ]} />
    </>
  );
}
