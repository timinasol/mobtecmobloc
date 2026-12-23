'use client';
import { use, useState } from 'react';
import { Lock, LockOpen, Pencil, RefreshCw } from 'lucide-react';
import { CheckinQr } from '@/components/checkin-qr';
import { MotoForm } from '@/components/moto-form';
import { transicoesPermitidas, type MotoResponse, type StatusMoto } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Card, CardTitle, Field, Info, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Bateria, Status } from '@/components/status';
import { Mapa } from '@/components/mapa';
import { patch, post, useAcao, useGet } from '@/hooks/use-api';
import { useAuth } from '@/lib/auth';
import { brl, data, dataHora } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

interface Telemetria { latitude: number; longitude: number; speedKmh: number; ignition: boolean | null; batteryPercent: number | null; online: boolean; fixTime: string }
interface Comando { id: string; tipo: string; origem: string; status: string; motivo: string; criadoEm: string; usuario: { nome: string } | null }

export default function MotoDetalhe({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { tem } = useAuth();
  const { data: m } = useGet<MotoResponse>(`/motos/${id}`);
  const tel = useGet<Telemetria>(`/motos/${id}/telemetria`);
  const { data: comandos } = useGet<Comando[]>('/rastreamento/comandos', { motoId: id });
  const { data: locacoes } = useGet<{ data: Array<{ id: string; status: string; dataInicio: string; dataFim: string; valorCentavos: number; cliente?: { nome: string } }> }>('/locacoes', { motoId: id, pageSize: 10 });
  const { data: manut } = useGet<{ data: Array<{ id: string; tipo: string; status: string; descricao: string; abertaEm: string; custoCentavos: number }> }>(tem('manutencoes.ver') ? '/manutencoes' : null, { motoId: id });
  const [bloqueio, setBloqueio] = useState<null | boolean>(null);
  const [mudarStatus, setMudarStatus] = useState(false);
  const [editar, setEditar] = useState(false);

  if (!m) return null;
  const t = tel.data;
  return (
    <>
      <PageHeader
        titulo={m.nome}
        descricao={[m.cor || "Cor não cadastrada", m.modelo, `chassi ${m.chassi}`].filter(Boolean).join(" · ")}
        acoes={
          <>
            {tem('motos.gerenciar') && <Button variant="outline" onClick={() => setEditar(true)}><Pencil className="h-4 w-4" /> Editar</Button>}
            {tem('motos.gerenciar') && <Button variant="outline" onClick={() => setMudarStatus(true)}>Alterar status</Button>}
            {tem('motos.bloquear') && (m.bloqueada
              ? <Button variant="secondary" onClick={() => setBloqueio(false)}><LockOpen className="h-4 w-4" /> Desbloquear</Button>
              : <Button variant="danger" onClick={() => setBloqueio(true)}><Lock className="h-4 w-4" /> Bloquear</Button>)}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardTitle>Identificação</CardTitle>
          <dl className="grid grid-cols-2 gap-3">
            <Info rotulo="Status"><Status valor={m.status} /></Info>
            <Info rotulo="Bloqueada">{m.bloqueada ? 'Sim' : 'Não'}</Info>
            <Info rotulo="Chassi"><span className="font-mono text-xs">{m.chassi}</span></Info>
            <Info rotulo="Identificador"><span className="font-mono text-xs">{m.imeiRastreador}</span></Info>
            <Info rotulo="CPF/CNPJ do pagador">{m.cpfCnpjPagador ? formatarDocumento(m.cpfCnpjPagador) : <span className="text-danger">Falta preencher</span>}</Info>
            <Info rotulo="Nº Nota">{m.numeroNota}</Info>
            <Info rotulo="Marca / modelo">{[m.marca, m.modelo].filter(Boolean).join(' ') || null}</Info>
            <Info rotulo="Motor">{m.numeroMotor}</Info>
            <Info rotulo="Device Traccar">{m.trackerDeviceId}</Info>
            <Info rotulo="Cor / ano">{[m.cor, m.ano].filter(Boolean).join(' · ')}</Info>
            <Info rotulo="Hodômetro">{m.hodometroKm} km</Info>
            <Info rotulo="Autonomia">{m.autonomiaKm ? `${m.autonomiaKm} km` : null}</Info>
            <Info rotulo="Potência">{m.potenciaW ? `${m.potenciaW} W` : null}</Info>
          </dl>
        </Card>
        <Card className="xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <CardTitle className="mb-0">Telemetria ao vivo</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => tel.refetch()}><RefreshCw className="h-4 w-4" /></Button>
          </div>
          {tel.isError ? <p className="text-sm text-danger">Rastreador indisponível.</p> : t ? (
            <>
              <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Info rotulo="Conexão">{t.online ? '🟢 Online' : '⚪ Offline'}</Info>
                <Info rotulo="Ignição">{t.ignition === null ? '—' : t.ignition ? 'Ligada' : 'Desligada'}</Info>
                <Info rotulo="Velocidade">{t.speedKmh} km/h</Info>
                <Info rotulo="Bateria"><Bateria valor={t.batteryPercent} /></Info>
                <Info rotulo="Posição em">{dataHora(t.fixTime)}</Info>
              </dl>
              <Mapa motos={[{ ...m, ultimaLat: t.latitude, ultimaLng: t.longitude, velocidadeKmh: t.speedKmh, bateriaAtual: t.batteryPercent }]} altura={260} ajustar={false} />
            </>
          ) : <p className="text-sm text-muted">Carregando…</p>}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <CheckinQr motoId={id} nome={m.nome} chassi={m.chassi} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <div className="min-w-0">
          <CardTitle>Comandos do rastreador</CardTitle>
          <Tabela linhas={comandos} chave={(c) => c.id} vazio="Nenhum comando enviado." colunas={[
            { titulo: 'Quando', render: (c) => dataHora(c.criadoEm) },
            { titulo: 'Tipo', render: (c) => rotulo(c.tipo) },
            { titulo: 'Status', render: (c) => <Status valor={c.status} /> },
            { titulo: 'Autor', render: (c) => c.usuario?.nome ?? 'Sistema' },
            { titulo: 'Motivo', render: (c) => <span className="text-xs">{c.motivo}</span> },
          ]} />
        </div>
        <div className="min-w-0">
          <CardTitle>Locações</CardTitle>
          <Tabela linhas={locacoes?.data} chave={(l) => l.id} vazio="Sem locações." colunas={[
            { titulo: 'Cliente', render: (l) => l.cliente?.nome ?? '—' },
            { titulo: 'Período', render: (l) => `${data(l.dataInicio)} → ${data(l.dataFim)}` },
            { titulo: 'Valor', render: (l) => brl(l.valorCentavos) },
            { titulo: 'Status', render: (l) => <Status valor={l.status} /> },
          ]} />
          {tem('manutencoes.ver') && <>
          <CardTitle className="mt-6">Manutenções</CardTitle>
          <Tabela linhas={manut?.data} chave={(x) => x.id} vazio="Sem manutenções." colunas={[
            { titulo: 'Abertura', render: (x) => data(x.abertaEm) },
            { titulo: 'Tipo', render: (x) => rotulo(x.tipo) },
            { titulo: 'Descrição', render: (x) => x.descricao },
            { titulo: 'Status', render: (x) => <Status valor={x.status} /> },
          ]} />
          </>}
        </div>
      </div>

      <BloqueioDialog motoId={id} bloquear={bloqueio} onFechar={() => setBloqueio(null)} />
      <StatusDialog motoId={id} atual={m.status} aberto={mudarStatus} onFechar={() => setMudarStatus(false)} />
      <Dialog aberto={editar} onFechar={() => setEditar(false)} titulo="Editar moto" largura="max-w-xl">
        {editar && <MotoForm moto={m} onFechar={() => setEditar(false)} />}
      </Dialog>
    </>
  );
}

function BloqueioDialog({ motoId, bloquear, onFechar }: { motoId: string; bloquear: boolean | null; onFechar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const acao = useAcao(() => post(`/motos/${motoId}/bloqueio`, { bloquear, motivo }), { sucesso: bloquear ? 'Comando de bloqueio enviado' : 'Moto desbloqueada', onSucesso: onFechar });
  return (
    <Dialog aberto={bloquear !== null} onFechar={onFechar} titulo={bloquear ? 'Bloquear moto' : 'Desbloquear moto'}>
      {bloquear && <p className="mb-3 rounded-lg bg-yellow-50 p-3 text-sm">🔒 Trava de segurança: o bloqueio só é enviado com a moto parada (ignição desligada ou abaixo de 5 km/h). Em movimento, o comando fica agendado e a central é alertada.</p>}
      <Field label="Motivo (obrigatório, fica na auditoria)"><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onFechar}>Cancelar</Button>
        <Button variant={bloquear ? 'danger' : 'default'} disabled={motivo.trim().length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Confirmar</Button>
      </div>
    </Dialog>
  );
}

function StatusDialog({ motoId, atual, aberto, onFechar }: { motoId: string; atual: StatusMoto; aberto: boolean; onFechar: () => void }) {
  const opcoes = transicoesPermitidas(atual);
  const [status, setStatus] = useState<string>('');
  const [motivo, setMotivo] = useState('');
  const acao = useAcao(() => patch(`/motos/${motoId}/status`, { status, motivo: motivo || undefined }), { sucesso: 'Status alterado', onSucesso: onFechar });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Alterar status">
      <p className="mb-3 text-sm text-muted">Somente transições permitidas pela máquina de estados a partir de <Status valor={atual} />.</p>
      <Field label="Novo status"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Selecione</option>{opcoes.map((o) => <option key={o}>{o}</option>)}</Select></Field>
      <Field label="Motivo" className="mt-3"><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button disabled={!status} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Salvar</Button></div>
    </Dialog>
  );
}

function formatarDocumento(d: string) {
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
}
