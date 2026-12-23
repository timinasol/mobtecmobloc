'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { FileText, Pencil, Printer, QrCode, Trash2 } from 'lucide-react';
import { descreverParte, mascaraMoeda, type LocacaoResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { SeletorMoto } from '@/components/moto';
import { Dialog } from '@/components/ui/dialog';
import { Card, CardTitle, Field, Info, Input, PageHeader, Textarea } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { CobrarDialog } from '@/components/cobrar';
import { ReceberDialog, type CobrancaReceber } from '@/components/receber';
import { del, patch, post, useAcao, useGet } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brl, data, dataHora, reaisParaCentavos } from '@/lib/utils';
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
  const [editar, setEditar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const checkinManual = useAcao(() => post(`/locacoes/${id}/checkin-manual`, {}), { sucesso: 'Moto liberada. O tempo da locação começou agora.', onSucesso: () => setLiberar(false) });
  const renovar = useAcao(() => post(`/locacoes/${id}/renovar`, {}), { sucesso: 'Renovação criada (aditivo + fatura)' });
  const reenviar = useAcao((contratoId: string) => post(`/contratos/${contratoId}/reenviar`), { sucesso: 'Link de assinatura reenviado ao cliente' });
  const gerarContrato = useAcao(() => post(`/contratos/locacao/${id}/gerar`), { sucesso: 'Contrato gerado' });
  if (!l) return null;

  async function abrirPdf(contratoId: string) {
    const r = await api<{ url: string }>(`/contratos/${contratoId}/pdf`);
    window.open(r.url, '_blank');
  }

  /** Imprime o contrato no balcão: carrega o PDF num quadro escondido e abre a impressão; sem isso, abre o PDF para imprimir pelo navegador. */
  async function imprimirPdf(contratoId: string) {
    const r = await api<{ url: string }>(`/contratos/${contratoId}/pdf`);
    try {
      const res = await fetch(r.url);
      if (!res.ok) throw new Error();
      const blob = URL.createObjectURL(await res.blob());
      const quadro = document.createElement('iframe');
      quadro.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
      quadro.src = blob;
      quadro.onload = () => {
        quadro.contentWindow?.focus();
        quadro.contentWindow?.print();
        setTimeout(() => {
          quadro.remove();
          URL.revokeObjectURL(blob);
        }, 60_000);
      };
      document.body.appendChild(quadro);
    } catch {
      window.open(r.url, '_blank');
    }
  }

  return (
    <>
      <PageHeader
        titulo={`Locação · ${l.cliente?.nome ?? ''}`}
        descricao={[l.moto?.nome, l.moto?.cor, l.moto?.modelo].filter(Boolean).join(' · ')}
        acoes={(
          <>
            {tem('locacoes.renovar') && (l.status === 'ATIVA' || l.status === 'VENCIDA') && <Button variant="secondary" loading={renovar.isPending} onClick={() => renovar.mutate(undefined)}>Renovar</Button>}
            {tem('locacoes.trocar_moto') && (l.status === 'ATIVA' || l.status === 'VENCIDA') && <Button variant="outline" onClick={() => setTrocar(true)}>Trocar moto</Button>}
            {tem('vistorias.realizar') && (l.status === 'ATIVA' || l.status === 'VENCIDA' || l.status === 'PENDENTE_VISTORIA') && <Link href={`/painel/vistorias/nova?locacao=${id}`}><Button variant="outline">Registrar vistoria</Button></Link>}
            {tem('vistorias.liberar_moto') && l.status === 'AGUARDANDO_CHECKIN' && <Link href={`/painel/vistorias/nova?locacao=${id}`}><Button><QrCode className="h-4 w-4" aria-hidden /> Liberar moto (ler QR)</Button></Link>}
            {tem('motos.bloquear') && l.status === 'AGUARDANDO_CHECKIN' && <Button variant="outline" onClick={() => setLiberar(true)}>Liberar sem QR</Button>}
            {tem('locacoes.cancelar') && (l.status === 'PENDENTE_ASSINATURA' || l.status === 'PENDENTE_VISTORIA' || l.status === 'PENDENTE_PAGAMENTO' || l.status === 'AGUARDANDO_CHECKIN') && <Button variant="danger" onClick={() => setCancelar(true)}>Cancelar</Button>}
            {tem('locacoes.editar') && <Button variant="outline" onClick={() => setEditar(true)}><Pencil className="h-4 w-4" aria-hidden /> Editar</Button>}
            {tem('locacoes.excluir') && l.status !== 'ATIVA' && l.status !== 'VENCIDA' && <Button variant="ghost" className="text-red-600" onClick={() => setExcluir(true)}><Trash2 className="h-4 w-4" aria-hidden /> Excluir</Button>}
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
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void abrirPdf(c.id)}><FileText className="h-4 w-4" aria-hidden /> Ver PDF</Button>
                <Button size="sm" variant="outline" onClick={() => void imprimirPdf(c.id)}><Printer className="h-4 w-4" aria-hidden /> Imprimir</Button>
              </div>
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
          <p className="mt-2 text-xs text-muted">{l.contratos?.some((c) => c.provedorAssinatura === 'CLICKSIGN') ? 'Assinatura pela Clicksign (no app do cliente ou pelo link enviado); a confirmação chega sozinha. A assinatura é obrigatória antes da vistoria de entrega.' : 'O cliente assina pelo app (leitura completa + assinatura + evidências). A assinatura é obrigatória antes da vistoria de entrega.'}</p>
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
      {editar && <EditarDialog locacao={l} onFechar={() => setEditar(false)} />}
      <ExcluirDialog id={id} cliente={l.cliente?.nome ?? ''} naoIniciada={l.status !== 'CANCELADA' && l.status !== 'ENCERRADA'} aberto={excluir} onFechar={() => setExcluir(false)} />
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
  const acao = useAcao(() => post(`/locacoes/${id}/trocar-moto`, f), { sucesso: 'Moto trocada; anterior foi para manutenção', onSucesso: onFechar });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Trocar moto">
      <SeletorMoto ativo={aberto} valor={f.novaMotoId} onChange={(novaMotoId) => setF({ ...f, novaMotoId })} rotulo="Nova moto" />
      <Field label="Motivo" className="mt-3"><Textarea value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button disabled={!f.novaMotoId || f.motivo.length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Trocar</Button></div>
    </Dialog>
  );
}

/** Data para o campo datetime-local, no horário do navegador. */
function paraCampo(d: string | Date): string {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
}
const reais = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

function EditarDialog({ locacao: l, onFechar }: { locacao: LocacaoResponse; onFechar: () => void }) {
  const fechada = l.status === 'CANCELADA' || l.status === 'ENCERRADA';
  const [f, setF] = useState({ dataInicio: paraCampo(l.dataInicio), dataFim: paraCampo(l.dataFim), valor: reais(l.valorCentavos), caucao: reais(l.caucaoCentavos), observacoes: l.observacoes ?? '' });
  const datasOk = !f.dataInicio || !f.dataFim || new Date(f.dataFim) > new Date(f.dataInicio);
  const body = () => {
    if (fechada) return { observacoes: f.observacoes.trim() || null };
    const b: Record<string, unknown> = { observacoes: f.observacoes.trim() || null };
    if (f.dataInicio !== paraCampo(l.dataInicio)) b.dataInicio = new Date(f.dataInicio).toISOString();
    if (f.dataFim !== paraCampo(l.dataFim)) b.dataFim = new Date(f.dataFim).toISOString();
    if (reaisParaCentavos(f.valor) !== l.valorCentavos) b.valorCentavos = reaisParaCentavos(f.valor);
    if (reaisParaCentavos(f.caucao || '0') !== l.caucaoCentavos) b.caucaoCentavos = reaisParaCentavos(f.caucao || '0');
    return b;
  };
  const acao = useAcao(() => patch(`/locacoes/${l.id}`, body()), { sucesso: 'Locação atualizada', onSucesso: onFechar });
  return (
    <Dialog aberto onFechar={onFechar} titulo="Editar locação">
      {fechada && <p className="mb-3 rounded-lg bg-bg p-3 text-sm text-muted">Locação {l.status === 'CANCELADA' ? 'cancelada' : 'encerrada'}: só as observações podem mudar.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Início"><Input type="datetime-local" value={f.dataInicio} disabled={fechada} onChange={(e) => setF({ ...f, dataInicio: e.target.value })} /></Field>
        <Field label="Devolução" erro={datasOk ? undefined : 'A devolução precisa ser depois do início.'}><Input type="datetime-local" value={f.dataFim} disabled={fechada} onChange={(e) => setF({ ...f, dataFim: e.target.value })} /></Field>
        <Field label="Valor (R$)"><Input value={f.valor} disabled={fechada} inputMode="numeric" onChange={(e) => setF({ ...f, valor: mascaraMoeda(e.target.value) })} /></Field>
        <Field label="Caução (R$)"><Input value={f.caucao} disabled={fechada} inputMode="numeric" onChange={(e) => setF({ ...f, caucao: mascaraMoeda(e.target.value) })} /></Field>
        <Field label="Observações" className="sm:col-span-2"><Textarea value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Field>
      </div>
      {!fechada && <p className="mt-2 text-xs text-muted">Mudar valor ou caução ajusta a cobrança em aberto. Se ela já foi paga, lance a diferença no Financeiro. Devolução vencida movida para o futuro volta a locação para ativa.</p>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button disabled={!datasOk || !f.dataInicio || !f.dataFim || !f.valor} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Salvar alterações</Button></div>
    </Dialog>
  );
}

function ExcluirDialog({ id, cliente, naoIniciada, aberto, onFechar }: { id: string; cliente: string; naoIniciada: boolean; aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [motivo, setMotivo] = useState('');
  const acao = useAcao(() => del(`/locacoes/${id}`, { motivo }), { sucesso: 'Locação excluída', invalidar: [['/locacoes']], onSucesso: () => router.push('/painel/locacoes') });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo={`Excluir a locação de ${cliente}?`}>
      <p className="text-sm text-muted">
        {naoIniciada ? 'A locação é cancelada antes: a moto volta para o estoque e as cobranças em aberto são canceladas. ' : ''}
        Ela some das listas. Pagamentos já recebidos continuam no Financeiro e a exclusão fica na auditoria.
      </p>
      <Field label="Motivo" className="mt-3"><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Voltar</Button><Button variant="danger" disabled={motivo.trim().length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Excluir locação</Button></div>
    </Dialog>
  );
}
