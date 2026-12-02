'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { apenasDigitos, isVinValido, mascaraVin, type MotoResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, PageHeader, Select } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { Bateria, Status } from '@/components/status';
import { post, useAcao, useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dataHora } from '@/lib/utils';

const STATUS = ['', 'DISPONIVEL', 'RESERVADA', 'LOCADA', 'MANUTENCAO', 'BLOQUEADA', 'SINISTRADA', 'INATIVA'];

export default function FrotaPage() {
  const router = useRouter();
  const { pode } = useAuth();
  const [filtros, setFiltros] = useState({ status: '', busca: '', modelo: '', page: 1 });
  const [novo, setNovo] = useState(false);
  const { data, isLoading } = useGet<Paginado<MotoResponse>>('/motos', { ...filtros, pageSize: 20 });

  return (
    <>
      <PageHeader
        titulo="Frota"
        descricao="Motos identificadas pelo chassi (VIN)"
        acoes={pode('ADMIN', 'OPERACAO') && <Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Cadastrar moto</Button>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Input placeholder="Buscar chassi, IMEI ou motor" value={filtros.busca} onChange={(e) => setFiltros({ ...filtros, busca: e.target.value, page: 1 })} />
        <Input placeholder="Modelo" value={filtros.modelo} onChange={(e) => setFiltros({ ...filtros, modelo: e.target.value, page: 1 })} />
        <Select value={filtros.status} onChange={(e) => setFiltros({ ...filtros, status: e.target.value, page: 1 })}>
          {STATUS.map((s) => <option key={s} value={s}>{s || 'Todos os status'}</option>)}
        </Select>
      </div>
      <Tabela
        carregando={isLoading}
        linhas={data?.data}
        chave={(m) => m.id}
        onClick={(m) => router.push(`/painel/frota/${m.id}`)}
        colunas={[
          { titulo: 'Chassi', render: (m) => <span className="font-mono text-xs">{m.chassi}</span> },
          { titulo: 'Modelo', render: (m) => <>{m.marca} {m.modelo} <span className="text-muted">· {m.cor}</span></> },
          { titulo: 'Status', render: (m) => <span className="flex gap-1"><Status valor={m.status} />{m.bloqueada && m.status !== 'BLOQUEADA' && <Status valor="BLOQUEADA" />}</span> },
          { titulo: 'Bateria', render: (m) => <Bateria valor={m.bateriaAtual} /> },
          { titulo: 'IMEI', render: (m) => <span className="font-mono text-xs">{m.imeiRastreador ?? '—'}</span> },
          { titulo: 'Última comunicação', render: (m) => dataHora(m.ultimaComunicacaoEm) },
        ]}
      />
      <Paginacao meta={data?.meta} onPage={(page) => setFiltros({ ...filtros, page })} />
      <NovaMoto aberto={novo} onFechar={() => setNovo(false)} />
    </>
  );
}

function NovaMoto({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const [f, setF] = useState({ chassi: '', numeroMotor: '', marca: 'Mobloc', modelo: '', cor: '', ano: String(new Date().getFullYear()), imeiRastreador: '', autonomiaKm: '', potenciaW: '', modeloBateria: 'LITIO_72V' });
  const criar = useAcao(() => post('/motos', {
    chassi: f.chassi, numeroMotor: f.numeroMotor, marca: f.marca, modelo: f.modelo, cor: f.cor, ano: Number(f.ano), modeloBateria: f.modeloBateria,
    ...(f.imeiRastreador ? { imeiRastreador: f.imeiRastreador } : {}),
    ...(f.autonomiaKm ? { autonomiaKm: Number(f.autonomiaKm) } : {}),
    ...(f.potenciaW ? { potenciaW: Number(f.potenciaW) } : {}),
  }), { sucesso: 'Moto cadastrada', onSucesso: onFechar });
  const vinOk = !f.chassi || isVinValido(f.chassi);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Cadastrar moto" largura="max-w-2xl">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); criar.mutate(undefined); }}>
        <Field label="Chassi (VIN)" dica={vinOk ? '17 caracteres, sem I, O e Q' : '⚠️ VIN inválido'} className="sm:col-span-2">
          <Input value={f.chassi} onChange={(e) => setF({ ...f, chassi: mascaraVin(e.target.value) })} maxLength={17} className={`font-mono uppercase ${vinOk ? '' : 'border-danger'}`} required />
        </Field>
        <Field label="Nº do motor"><Input value={f.numeroMotor} onChange={(e) => setF({ ...f, numeroMotor: e.target.value.toUpperCase().replace(/\s/g, '') })} className="font-mono uppercase" required /></Field>
        <Field label="IMEI do rastreador" dica="Sem rastreador a moto não pode ser locada"><Input value={f.imeiRastreador} onChange={(e) => setF({ ...f, imeiRastreador: apenasDigitos(e.target.value, 20) })} inputMode="numeric" className="font-mono" placeholder="Somente números" /></Field>
        <Field label="Marca"><Input value={f.marca} onChange={set('marca')} required /></Field>
        <Field label="Modelo"><Input value={f.modelo} onChange={set('modelo')} required /></Field>
        <Field label="Cor"><Input value={f.cor} onChange={set('cor')} required /></Field>
        <Field label="Ano"><Input type="number" value={f.ano} onChange={set('ano')} required /></Field>
        <Field label="Autonomia (km)"><Input type="number" value={f.autonomiaKm} onChange={set('autonomiaKm')} /></Field>
        <Field label="Potência (W)"><Input type="number" value={f.potenciaW} onChange={set('potenciaW')} /></Field>
        <Field label="Bateria"><Select value={f.modeloBateria} onChange={set('modeloBateria')}><option value="LITIO_72V">Lítio 72 V</option><option value="LITIO_60V">Lítio 60 V</option></Select></Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="outline" onClick={onFechar}>Cancelar</Button>
          <Button loading={criar.isPending} disabled={!vinOk}>Cadastrar</Button>
        </div>
      </form>
    </Dialog>
  );
}
