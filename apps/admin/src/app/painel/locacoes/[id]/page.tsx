'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { FileText } from 'lucide-react';
import { descreverParte, type LocacaoResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Card, CardTitle, Field, Info, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { CobrarDialog } from '@/components/cobrar';
import { ReceberDialog, type CobrancaReceber } from '@/components/receber';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brl, data, dataHora } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

export default function LocacaoDetalhe({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { tem } = useAuth();
  const { data: l } = useGet<LocacaoResponse>(`/locacoes/${id}`);
  const [cancelar, setCancelar] = useState(false);
  const [trocar, setTrocar] = useState(false);
  const [cobrar, setCobrar] = useState<string | null>(null);
  const [receber, setReceber] = useState<CobrancaReceber | null>(null);
  const [liberar, setLiberar] = useState(false);
  const checkinManual = useAcao(() => post(`/locacoes/${id}/checkin-manual`, {}), { sucesso: 'Moto liberada. O tempo da locação começou agora.', onSucesso: () => setLiberar(false) });
  const renovar = useAcao(() => post(`/locacoes/${id}/renovar`, {}), { sucesso: 'Renovação criada (aditivo + fatura)' });
  const reenviar = useAcao((contratoId: string) => post(`/contratos/${contratoId}/reenviar`), { sucesso: 'Link de assinatura reenviado ao cliente' });
  const gerarContrato = useAcao(() => post(`/contratos/locacao/${id}/gerar`), { sucesso: 'Contrato gerado' });
  if (!l) return null;

  async function abrirPdf(contratoId: string) {
    const r = await api<{ url: string }>(`/contratos/${contratoId}/pdf`);
    window.open(r.url, '_blank');
  }

  return (
    <>
      <PageHeader
        titulo={`Locação · ${l.cliente?.nome ?? ''}`}
        descricao={`${l.moto?.modelo} · ${l.moto?.chassi}`}
        acoes={(
          <>
            {tem('locacoes.renovar') && (l.status === 'ATIVA' || l.status === 'VENCIDA') && <Button variant="secondary" loading={renovar.isPending} onClick={() => renovar.mutate(undefined)}>Renovar</Button>}
            {tem('locacoes.trocar_moto') && (l.status === 'ATIVA' || l.status === 'VENCIDA') && <Button variant="outline" onClick={() => setTrocar(true)}>Trocar moto</Button>}
            {tem('vistorias.realizar') && (l.status === 'ATIVA' || l.status === 'VENCIDA' || l.status === 'PENDENTE_VISTORIA') && <Link href={`/painel/vistorias/nova?locacao=${id}`}><Button variant="outline">Registrar vistoria</Button></Link>}
            {tem('motos.bloquear') && l.status === 'AGUARDANDO_CHECKIN' && <Button onClick={() => setLiberar(true)}>Liberar moto (check-in manual)</Button>}
            {tem('locacoes.cancelar') && (l.status === 'PENDENTE_ASSINATURA' || l.status === 'PENDENTE_VISTORIA' || l.status === 'PENDENTE_PAGAMENTO' || l.status === 'AGUARDANDO_CHECKIN') && <Button variant="danger" onClick={() => setCancelar(true)}>Cancelar</Button>}
          </>
        )}
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardTitle>Resumo</CardTitle>
          <dl className="grid grid-cols-2 gap-3">
            <Info rotulo="Status"><Status valor={l.status} /></Info>
            <Info rotulo="Pagamento"><Status valor={l.statusPagamento} /></Info>
            <Info rotulo="Plano">{l.plano?.nome}</Info>
            <Info rotulo="Valor">{brl(l.valorCentavos)}</Info>
            <Info rotulo="Caução">{brl(l.caucaoCentavos)}</Info>
            <Info rotulo="Início">{dataHora(l.dataInicio)}</Info>
            <Info rotulo="Fim">{dataHora(l.dataFim)}</Info>
            <Info rotulo="Moto">{l.moto && <Link className="text-brand-blue" href={`/painel/frota/${l.moto.id}`}>{l.moto.chassi}</Link>}</Info>
          </dl>
          {l.locacaoOrigemId && <p className="mt-3 text-sm">Renovação de <Link className="text-brand-blue" href={`/painel/locacoes/${l.locacaoOrigemId}`}>locação anterior</Link></p>}
          {l.observacoes && <p className="mt-3 text-sm text-muted">{l.observacoes}</p>}
        </Card>
        <Card>
          <CardTitle>Contratos</CardTitle>
          {l.contratos?.length ? l.contratos.map((c) => (
            <div key={c.id} className="mb-2 rounded-lg border border-border p-3 text-sm">
              <button onClick={() => abrirPdf(c.id)} className="flex w-full items-center gap-3 text-left hover:text-brand-blue">
                <FileText className="h-5 w-5 text-brand-blue" /> {c.tipo === 'CONTRATO' ? 'Contrato' : 'Aditivo'} <span className="ml-auto"><Status valor={c.status} /></span>
              </button>
              {c.provedorAssinatura === 'CLICKSIGN' && (
                <div className="mt-2 flex items-center justify-between text-xs text-muted">
                  <span>Clicksign · {c.statusExterno ?? '—'}</span>
                  {c.status === 'PENDENTE' && <Button size="sm" variant="ghost" loading={reenviar.isPending} onClick={() => reenviar.mutate(c.id)}>Reenviar link</Button>}
                </div>
              )}
            </div>
          )) : (
            <div className="text-sm text-muted">Nenhum contrato. <Button size="sm" variant="outline" loading={gerarContrato.isPending} onClick={() => gerarContrato.mutate(undefined)}>Gerar</Button></div>
          )}
          <p className="mt-2 text-xs text-muted">{l.contratos?.some((c) => c.provedorAssinatura === 'CLICKSIGN') ? 'Assinatura pela Clicksign: o cliente recebe o link por e-mail/WhatsApp; a confirmação chega por webhook.' : 'O cliente assina pelo app (leitura completa + assinatura + evidências).'}</p>
        </Card>
        <Card>
          <CardTitle>Fluxo</CardTitle>
          <ol className="space-y-2 text-sm">
            {[
              ['Pagamento inicial', l.statusPagamento === 'PAGO' || l.pagamentos?.some((p) => p.status === 'PAGO')],
              ['Contrato assinado', l.contratos?.some((c) => c.status === 'ASSINADO')],
              ['Vistoria de entrega', ['AGUARDANDO_CHECKIN', 'ATIVA', 'VENCIDA', 'ENCERRADA'].includes(l.status)],
              ...(l.status === 'AGUARDANDO_CHECKIN' || l.checkinEm ? [['Check-in na moto', !!l.checkinEm] as const] : []),
              ['Devolução', l.status === 'ENCERRADA'],
            ].map(([t, ok]) => <li key={String(t)} className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${ok ? 'bg-success' : 'bg-slate-300'}`} />{t}</li>)}
          </ol>
        </Card>
      </div>
      <CardTitle className="mt-6">Pagamentos</CardTitle>
      <Tabela linhas={l.pagamentos} chave={(p) => p.id} colunas={[
        { titulo: 'Tipo', render: (p) => rotulo(p.tipo) },
        { titulo: 'Vencimento', render: (p) => data(p.vencimento) },
        { titulo: 'Valor', render: (p) => brl(p.valorCentavos) },
        { titulo: 'Como pagou', render: (p) => p.partes?.length ? <span className="text-xs">{p.partes.map((pt) => descreverParte({ metodo: pt.metodo as 'PIX', tipoCartao: pt.tipoCartao ?? undefined, parcelas: pt.parcelas ?? undefined, bandeira: pt.bandeira ?? undefined })).join(' + ')}</span> : p.status === 'PAGO' ? rotulo(p.metodo) : '—' },
        { titulo: 'Status', render: (p) => <Status valor={p.status} /> },
        { titulo: 'Pago em', render: (p) => dataHora(p.pagoEm) },
        { titulo: '', render: (p) => (p.status === 'PENDENTE' || p.status === 'ATRASADO') ? (
          <div className="flex flex-wrap justify-end gap-1">
            {tem('pagamentos.receber') && <Button size="sm" onClick={() => setReceber({ id: p.id, valorCentavos: p.valorCentavos, descricao: p.descricao, cliente: l.cliente?.nome })}>Receber</Button>}
            {tem('pagamentos.cobrar') && <Button size="sm" variant="outline" onClick={() => setCobrar(p.id)}>Enviar PIX</Button>}
          </div>
        ) : null },
      ]} />
      <CancelarDialog id={id} aberto={cancelar} onFechar={() => setCancelar(false)} />
      <TrocarMotoDialog id={id} aberto={trocar} onFechar={() => setTrocar(false)} />
      <CobrarDialog pagamentoId={cobrar} onFechar={() => setCobrar(null)} />
      <ReceberDialog cobranca={receber} onFechar={() => setReceber(null)} />
      <Dialog aberto={liberar} onFechar={() => setLiberar(false)} titulo="Liberar moto sem o QR Code?">
        <p className="text-sm">Use quando o cliente não consegue ler o QR (celular sem câmera, etiqueta danificada). O sistema confere cadastro, contrato, pagamento e vistoria, desbloqueia <strong>{l.moto?.modelo} · {l.moto?.chassi}</strong> e o tempo da locação começa agora. Fica registrado na auditoria.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setLiberar(false)}>Voltar</Button>
          <Button loading={checkinManual.isPending} onClick={() => checkinManual.mutate(undefined)}>Liberar moto</Button>
        </div>
      </Dialog>
    </>
  );
}

function CancelarDialog({ id, aberto, onFechar }: { id: string; aberto: boolean; onFechar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const acao = useAcao(() => post(`/locacoes/${id}/cancelar`, { motivo }), { sucesso: 'Locação cancelada, moto liberada', onSucesso: onFechar });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Cancelar locação">
      <Field label="Motivo"><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      <p className="mt-2 text-xs text-muted">Cobranças em aberto são canceladas. Pagamentos já confirmados aparecem para estorno no Financeiro.</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Voltar</Button><Button variant="danger" disabled={motivo.length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Cancelar locação</Button></div>
    </Dialog>
  );
}

function TrocarMotoDialog({ id, aberto, onFechar }: { id: string; aberto: boolean; onFechar: () => void }) {
  const [f, setF] = useState({ novaMotoId: '', motivo: '' });
  const motos = useGet<{ data: Array<{ id: string; chassi: string; modelo: string }> }>(aberto ? '/motos' : null, { status: 'DISPONIVEL', pageSize: 100 });
  const acao = useAcao(() => post(`/locacoes/${id}/trocar-moto`, f), { sucesso: 'Moto trocada; anterior foi para manutenção', onSucesso: onFechar });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Trocar moto">
      <Field label="Nova moto"><Select value={f.novaMotoId} onChange={(e) => setF({ ...f, novaMotoId: e.target.value })}><option value="">Selecione</option>{motos.data?.data.map((m) => <option key={m.id} value={m.id}>{m.modelo} · {m.chassi}</option>)}</Select></Field>
      <Field label="Motivo" className="mt-3"><Textarea value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button disabled={!f.novaMotoId || f.motivo.length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Trocar</Button></div>
    </Dialog>
  );
}
