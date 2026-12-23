'use client';
import { useEffect, useState } from 'react';
import { BadgeCheck, Download, FileImage, RefreshCw, Search } from 'lucide-react';
import { descreverParte, type ParteRecebimento } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Kpi, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { CobrarDialog } from '@/components/cobrar';
import { ReceberDialog, type CobrancaReceber } from '@/components/receber';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { api, baixar } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brl, cn, data, dataHora } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

type Parte = Pick<ParteRecebimento, 'metodo' | 'tipoCartao' | 'parcelas' | 'bandeira'> & { valorCentavos: number; tipoCartao?: 'CREDITO' | 'DEBITO'; trocoCentavos: number | null };
interface Pessoa { id: string; cliente: { id: string; nome: string }; moto: { chassi: string; modelo?: string } }
interface Pag {
  id: string; tipo: string; status: string; metodo: string | null; valorCentavos: number; valorPagoCentavos: number | null; vencimento: string; pagoEm: string | null;
  descricao: string | null; observacao: string | null; informadoPagoEm?: string | null; comprovanteKey?: string | null; locacao: Pessoa | null; reserva?: Pessoa | null; partes?: Array<Omit<Parte, 'tipoCartao' | 'parcelas' | 'bandeira'> & { tipoCartao: 'CREDITO' | 'DEBITO' | null; parcelas: number | null; bandeira: string | null }>;
}
interface Valor { valor: number; quantidade: number }
interface Lista { data: Pag[]; meta: { page: number; pageSize: number; total: number; totalPages: number }; resumo: { venceHoje: Valor; atrasado: Valor; recebidoHoje: Valor; recebidoMes: Valor } }

const ABAS = [
  { id: 'abertos', nome: 'A receber', filtro: { situacao: 'ABERTOS' } },
  { id: 'pix', nome: 'PIX para conferir', filtro: { situacao: 'PIX_INFORMADO' } },
  { id: 'atrasados', nome: 'Atrasados', filtro: { status: 'ATRASADO' } },
  { id: 'pagos', nome: 'Recebidos', filtro: { status: 'PAGO' } },
  { id: 'todos', nome: 'Todos', filtro: {} },
] as const;

function useAtrasado<T>(valor: T, ms = 300) {
  const [v, setV] = useState(valor);
  useEffect(() => { const t = setTimeout(() => setV(valor), ms); return () => clearTimeout(t); }, [valor, ms]);
  return v;
}

const diasAtraso = (venc: string) => Math.floor((Date.now() - new Date(venc).getTime()) / 86_400_000);
const pessoa = (p: Pag) => p.locacao ?? p.reserva ?? null;

/** "Dinheiro + Cartão de crédito 3x", ou o método simples. */
function formaPaga(p: Pag) {
  if (p.partes?.length) return p.partes.map((pt) => descreverParte({ metodo: pt.metodo as Parte['metodo'], tipoCartao: pt.tipoCartao ?? undefined, parcelas: pt.parcelas ?? undefined, bandeira: pt.bandeira ?? undefined })).join(' + ');
  return p.status === 'PAGO' && p.metodo ? rotulo(p.metodo) : '—';
}

export default function FinanceiroPage() {
  const { tem } = useAuth();
  const [aba, setAba] = useState<(typeof ABAS)[number]['id']>('abertos');
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [page, setPage] = useState(1);
  const buscaFinal = useAtrasado(busca.trim());
  useEffect(() => setPage(1), [aba, buscaFinal, tipo]);
  // Aviso do sino abre direto na aba certa (?aba=pix, ?aba=atrasados...).
  useEffect(() => {
    const pedida = new URLSearchParams(window.location.search).get('aba');
    if (pedida && ABAS.some((a) => a.id === pedida)) setAba(pedida as (typeof ABAS)[number]['id']);
  }, []);
  const filtro = ABAS.find((a) => a.id === aba)!.filtro;
  const { data: r, isLoading } = useGet<Lista>('/pagamentos', { ...filtro, busca: buscaFinal || undefined, tipo: tipo || undefined, page });
  const [cobrar, setCobrar] = useState<string | null>(null);
  const [receber, setReceber] = useState<CobrancaReceber | null>(null);
  const [estorno, setEstorno] = useState<Pag | null>(null);
  const [conferirPix, setConferirPix] = useState<Pag | null>(null);
  const pixAvisados = useGet<Lista>('/pagamentos', { situacao: 'PIX_INFORMADO', pageSize: 1 }, { refetchInterval: 60_000 });
  const qtdPix = pixAvisados.data?.meta.total ?? 0;
  const conciliar = useAcao(() => post<{ verificados: number; confirmados: number }>('/pagamentos/conciliar'), { sucesso: 'Conciliação concluída' });
  const podeReceber = tem('pagamentos.receber');
  const podeEstornar = tem('pagamentos.estornar');
  const podeExportar = tem('pagamentos.exportar');
  const podeCobrar = tem('pagamentos.cobrar');
  const res = r?.resumo;
  const abrirReceber = (p: Pag) => setReceber({ id: p.id, valorCentavos: p.valorCentavos, descricao: p.descricao, cliente: pessoa(p)?.cliente.nome });
  const vazio = aba === 'abertos' ? 'Nada a receber agora.' : aba === 'pix' ? 'Nenhum PIX para conferir. Quando o cliente tocar em “Já paguei” no app, ele aparece aqui.' : aba === 'atrasados' ? 'Ninguém atrasado.' : 'Nenhum pagamento encontrado.';
  const aberta = (p: Pag) => ['PENDENTE', 'ATRASADO'].includes(p.status);
  const acoes = (p: Pag) => (
    <>
      {podeReceber && aberta(p) && p.informadoPagoEm && <Button size="sm" onClick={() => setConferirPix(p)}><BadgeCheck className="h-4 w-4" aria-hidden /> Conferir PIX</Button>}
      {podeReceber && aberta(p) && <Button size="sm" variant={p.informadoPagoEm ? 'outline' : undefined} onClick={() => abrirReceber(p)}>Receber</Button>}
      {podeCobrar && aberta(p) && <Button size="sm" variant="outline" onClick={() => setCobrar(p.id)}>Enviar PIX</Button>}
      {podeEstornar && (aberta(p) || p.status === 'PAGO') && <Button size="sm" variant="ghost" onClick={() => setEstorno(p)}>{p.status === 'PAGO' ? 'Estornar' : 'Cancelar'}</Button>}
    </>
  );

  return (
    <>
      <PageHeader titulo="Financeiro" descricao="Receba no balcão, veja o que vence hoje e quem está atrasado" acoes={podeExportar && (
        <>
          <Button variant="outline" loading={conciliar.isPending} onClick={() => conciliar.mutate(undefined)}><RefreshCw className="h-4 w-4" /> Conciliar gateway</Button>
          <Button variant="outline" onClick={() => baixar('/pagamentos/exportar', 'recebiveis.csv', { status: 'status' in filtro ? filtro.status : undefined })}><Download className="h-4 w-4" /> Exportar CSV</Button>
        </>
      )} />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi titulo="Vence hoje" valor={brl(res?.venceHoje.valor)} detalhe={`${res?.venceHoje.quantidade ?? 0} fatura(s)`} tom="amarelo" />
        <Kpi titulo="Atrasado" valor={brl(res?.atrasado.valor)} detalhe={`${res?.atrasado.quantidade ?? 0} fatura(s)`} tom="vermelho" />
        <Kpi titulo="Recebido hoje" valor={brl(res?.recebidoHoje.valor)} detalhe={`${res?.recebidoHoje.quantidade ?? 0} pagamento(s)`} tom="verde" />
        <Kpi titulo="Recebido no mês" valor={brl(res?.recebidoMes.valor)} detalhe={`${res?.recebidoMes.quantidade ?? 0} pagamento(s)`} />
      </div>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="flex overflow-x-auto rounded-lg border border-border bg-white p-1" role="tablist" aria-label="Situação">
          {ABAS.map((a) => (
            <button key={a.id} role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
              className={cn('h-9 whitespace-nowrap rounded-md px-4 text-sm font-medium transition-colors duration-150', aba === a.id ? 'bg-brand-blue text-white' : 'text-brand-navy hover:bg-bg')}>
              {a.nome}{a.id === 'pix' && qtdPix > 0 && <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-xs font-semibold text-white">{qtdPix}</span>}
            </button>
          ))}
        </div>
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Buscar cliente</span>
          <span className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input className="pl-9" placeholder="Nome, CPF ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </span>
        </label>
        <Field label="Tipo" className="lg:w-48">
          <Select value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos</option>{['LOCACAO', 'RENOVACAO', 'CAUCAO', 'MULTA', 'AVARIA', 'OUTRO'].map((s) => <option key={s} value={s}>{rotulo(s)}</option>)}</Select>
        </Field>
      </div>

      <div className="hidden sm:block">
      <Tabela carregando={isLoading} linhas={r?.data} chave={(p) => p.id} vazio={vazio} colunas={[
        { titulo: 'Cliente', render: (p) => (
          <div className="min-w-0">
            <div className="font-medium">{pessoa(p)?.cliente.nome ?? '—'}</div>
            <div className="text-xs text-muted">{rotulo(p.tipo)}{p.descricao ? ` · ${p.descricao}` : ''}</div>
            {aberta(p) && p.informadoPagoEm && <div className="text-xs font-medium text-brand-blue">Cliente informou PIX em {dataHora(p.informadoPagoEm)}</div>}
          </div>
        ) },
        { titulo: 'Vencimento', render: (p) => {
          const atraso = ['PENDENTE', 'ATRASADO'].includes(p.status) ? diasAtraso(p.vencimento) : 0;
          return <span>{data(p.vencimento)}{atraso > 0 && <span className="block text-xs font-medium text-danger">{atraso} dia(s) de atraso</span>}</span>;
        } },
        { titulo: 'Valor', render: (p) => <span className="font-semibold">{brl(p.status === 'PAGO' ? (p.valorPagoCentavos ?? p.valorCentavos) : p.valorCentavos)}</span> },
        { titulo: 'Status', render: (p) => <Status valor={p.status} /> },
        { titulo: 'Como pagou', render: (p) => (
          <span className="text-xs">{formaPaga(p)}{p.pagoEm && <span className="block text-muted">{dataHora(p.pagoEm)}</span>}</span>
        ) },
        { titulo: '', render: (p) => <div className="flex flex-wrap justify-end gap-1">{acoes(p)}</div> },
      ]} />
      </div>

      {/* Celular: cada fatura num cartão, com o Receber à mão. */}
      <div className="grid gap-3 sm:hidden">
        {isLoading && <p className="rounded-xl border border-border bg-white p-4 text-sm text-muted">Carregando faturas…</p>}
        {!isLoading && !r?.data.length && <p className="rounded-xl border border-border bg-white p-4 text-sm text-muted">{vazio}</p>}
        {r?.data.map((p) => {
          const atraso = ['PENDENTE', 'ATRASADO'].includes(p.status) ? diasAtraso(p.vencimento) : 0;
          return (
            <div key={p.id} className="min-w-0 rounded-xl border border-border bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{pessoa(p)?.cliente.nome ?? '—'}</p>
                  <p className="truncate text-xs text-muted">{rotulo(p.tipo)}{p.descricao ? ` · ${p.descricao}` : ''}</p>
                </div>
                <p className="shrink-0 text-lg font-semibold">{brl(p.status === 'PAGO' ? (p.valorPagoCentavos ?? p.valorCentavos) : p.valorCentavos)}</p>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                <Status valor={p.status} />
                <span>vence {data(p.vencimento)}</span>
                {atraso > 0 && <span className="font-medium text-danger">{atraso} dia(s) de atraso</span>}
                {p.status === 'PAGO' && <span>{formaPaga(p)}</span>}
                {aberta(p) && p.informadoPagoEm && <span className="font-medium text-brand-blue">PIX informado {dataHora(p.informadoPagoEm)}</span>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 [&>button]:min-h-11 [&>button:first-child]:flex-1">{acoes(p)}</div>
            </div>
          );
        })}
      </div>
      <Paginacao meta={r?.meta} onPage={setPage} />
      <CobrarDialog pagamentoId={cobrar} onFechar={() => setCobrar(null)} />
      <ReceberDialog cobranca={receber} onFechar={() => setReceber(null)} />
      <EstornoDialog pag={estorno} onFechar={() => setEstorno(null)} />
      {conferirPix && <ConferirPixDialog pag={conferirPix} onFechar={() => setConferirPix(null)} />}
    </>
  );
}

/**
 * PIX na chave da empresa avisado pelo cliente: o financeiro confere no extrato e confirma com um clique.
 * A baixa registra PIX pelo valor exato, quem confirmou e quando (auditado), igual à baixa do balcão.
 */
function ConferirPixDialog({ pag, onFechar }: { pag: Pag; onFechar: () => void }) {
  const [comprovante, setComprovante] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const confirmar = useAcao(
    () => post(`/pagamentos/${pag.id}/baixa-manual`, { partes: [{ metodo: 'PIX', valorCentavos: pag.valorCentavos }], observacao: 'PIX na chave conferido no extrato (avisado pelo cliente no app)' }),
    { sucesso: 'PIX confirmado. O cliente já vê a fatura paga.', onSucesso: onFechar },
  );
  async function verComprovante() {
    setAbrindo(true);
    try {
      const r = await api<{ url: string }>(`/pagamentos/${pag.id}/comprovante`);
      setComprovante(r.url);
    } finally {
      setAbrindo(false);
    }
  }
  const nome = pessoa(pag)?.cliente.nome ?? 'o cliente';
  const pdf = comprovante?.split('?')[0]?.endsWith('.pdf');
  return (
    <Dialog aberto onFechar={onFechar} titulo={`Conferir PIX de ${nome}`}>
      <div className="rounded-lg bg-bg p-4">
        <p className="text-2xl font-semibold">{brl(pag.valorCentavos)}</p>
        <p className="text-sm text-muted">{rotulo(pag.tipo)}{pag.descricao ? ` · ${pag.descricao}` : ''}</p>
        <p className="mt-1 text-sm">Avisado no app em {dataHora(pag.informadoPagoEm)}</p>
      </div>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
        <li>Abra o extrato da conta da chave PIX.</li>
        <li>Ache um PIX de <strong>{brl(pag.valorCentavos)}</strong> perto desse horário (a identificação traz o código da fatura).</li>
        <li>Só confirme se o dinheiro já está na conta.</li>
      </ol>
      {pag.comprovanteKey && (
        <div className="mt-3">
          {comprovante ? (
            pdf ? <a href={comprovante} target="_blank" rel="noreferrer" className="text-sm font-medium text-brand-blue underline">Abrir comprovante (PDF)</a> : <img src={comprovante} alt={`Comprovante do PIX de ${nome}`} className="max-h-80 w-full rounded-lg border border-border object-contain" />
          ) : (
            <Button variant="outline" loading={abrindo} onClick={() => void verComprovante()}><FileImage className="h-4 w-4" aria-hidden /> Ver comprovante enviado</Button>
          )}
        </div>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onFechar}>Ainda não caiu</Button>
        <Button loading={confirmar.isPending} onClick={() => confirmar.mutate(undefined)}>Confirmar PIX de {brl(pag.valorCentavos)}</Button>
      </div>
    </Dialog>
  );
}

function EstornoDialog({ pag, onFechar }: { pag: Pag | null; onFechar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const pago = pag?.status === 'PAGO';
  const acao = useAcao(() => post(`/pagamentos/${pag!.id}/estorno`, { motivo }), { sucesso: pago ? 'Pagamento estornado' : 'Cobrança cancelada', onSucesso: () => { setMotivo(''); onFechar(); } });
  const nome = pag ? (pessoa(pag)?.cliente.nome ?? 'cliente') : '';
  return (
    <Dialog aberto={!!pag} onFechar={onFechar} titulo={pago ? `Estornar ${brl(pag?.valorPagoCentavos ?? pag?.valorCentavos)} de ${nome}?` : `Cancelar a cobrança de ${nome}?`}>
      <p className="mb-3 text-sm text-muted">{pago ? 'O valor volta a ficar em aberto no histórico como estornado. Isso não devolve dinheiro do balcão: faça a devolução à parte.' : 'A fatura deixa de ser cobrada.'}</p>
      <Field label="Motivo (fica registrado)"><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Voltar</Button><Button variant="danger" disabled={motivo.trim().length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>{pago ? 'Estornar pagamento' : 'Cancelar cobrança'}</Button></div>
    </Dialog>
  );
}
