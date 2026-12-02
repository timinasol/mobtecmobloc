'use client';
import { use, useState } from 'react';
import { FileImage, ShieldCheck, ShieldAlert } from 'lucide-react';
import { INSTRUCAO_DESAFIO, provaVidaSchema } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Card, CardTitle, Field, Info, Input, PageHeader, Textarea } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { patch, useAcao, useGet } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { brl, data } from '@/lib/utils';

interface Ficha {
  id: string; nome: string; email: string; cpf: string | null; telefone: string | null; createdAt: string;
  clienteProfile: { statusKyc: string; motivoReprovacao: string | null; score: number; listaRestritiva: boolean; motivoRestricao: string | null; logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null; cnhNumero: string | null; dataNascimento: string | null; consentimentoLgpdEm: string | null } | null;
  documentos: Array<{ id: string; tipo: string; createdAt: string; mimeType: string; provaVida: unknown }>;
  locacoes: Array<{ id: string; status: string; statusPagamento: string; dataInicio: string; dataFim: string; valorCentavos: number; moto: { chassi: string; modelo: string } }>;
  financeiro: Array<{ status: string; _sum: { valorCentavos: number | null }; _count: number }>;
}

export default function ClienteFicha({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { tem } = useAuth();
  const { data: c } = useGet<Ficha>(`/clientes/${id}`);
  const [decisao, setDecisao] = useState<null | 'APROVADO' | 'REPROVADO'>(null);
  const [restricao, setRestricao] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  if (!c) return null;
  const p = c.clienteProfile;

  async function verDocumento(docId: string) {
    const blob = await api<Blob>(`/clientes/${id}/documentos/${docId}`, { raw: true });
    setPreview(URL.createObjectURL(blob));
  }

  return (
    <>
      <PageHeader titulo={c.nome} descricao={`Cliente desde ${data(c.createdAt)}`} acoes={tem('clientes.analisar') && (
        <>
          <Button variant="outline" onClick={() => setDecisao('REPROVADO')}>Reprovar KYC</Button>
          <Button onClick={() => setDecisao('APROVADO')}>Aprovar KYC</Button>
          {tem('clientes.lista_restritiva') && <Button variant="ghost" onClick={() => setRestricao(true)}>{p?.listaRestritiva ? 'Remover da lista restritiva' : 'Lista restritiva'}</Button>}
        </>
      )} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardTitle>Dados</CardTitle>
          <dl className="grid grid-cols-2 gap-3">
            <Info rotulo="KYC"><Status valor={p?.statusKyc} /></Info>
            <Info rotulo="Score">{p?.score}</Info>
            <Info rotulo="CPF">{c.cpf}</Info>
            <Info rotulo="Nascimento">{data(p?.dataNascimento)}</Info>
            <Info rotulo="E-mail">{c.email}</Info>
            <Info rotulo="Telefone">{c.telefone}</Info>
            <Info rotulo="CNH">{p?.cnhNumero}</Info>
            <Info rotulo="Consentimento LGPD">{data(p?.consentimentoLgpdEm)}</Info>
          </dl>
          <p className="mt-3 text-sm">{p?.logradouro}, {p?.numero} — {p?.bairro}, {p?.cidade}/{p?.uf} · {p?.cep}</p>
          {p?.motivoReprovacao && <p className="mt-3 rounded bg-red-50 p-2 text-sm text-danger">Reprovado: {p.motivoReprovacao}</p>}
          {p?.listaRestritiva && <p className="mt-3 rounded bg-red-50 p-2 text-sm text-danger">Lista restritiva: {p.motivoRestricao}</p>}
        </Card>
        <Card>
          <CardTitle>Verificação de identidade</CardTitle>
          <p className="mb-3 text-xs text-muted">Selfie com prova de vida feita no app. Compare o rosto e os dados antes de aprovar. Arquivos criptografados; cada visualização fica na auditoria.</p>
          {c.documentos.length ? c.documentos.map((d) => (
            <button key={d.id} onClick={() => verDocumento(d.id)} className="mb-2 flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left text-sm hover:bg-bg">
              <FileImage className="h-5 w-5 text-brand-blue" aria-hidden />
              <span className="flex flex-col">
                {d.tipo.replace(/_/g, ' ')}
                {d.tipo === 'SELFIE' && <ProvaVidaInfo valor={d.provaVida} />}
              </span>
              <span className="ml-auto text-xs text-muted">{data(d.createdAt)}</span>
            </button>
          )) : <p className="text-sm text-muted">Nenhum documento enviado.</p>}
        </Card>
        <Card>
          <CardTitle>Financeiro</CardTitle>
          {c.financeiro.map((f) => <div key={f.status} className="flex justify-between py-1 text-sm"><Status valor={f.status} /> <span>{f._count} · {brl(f._sum.valorCentavos)}</span></div>)}
          {!c.financeiro.length && <p className="text-sm text-muted">Sem faturas.</p>}
        </Card>
      </div>
      <CardTitle className="mt-6">Locações</CardTitle>
      <Tabela linhas={c.locacoes} chave={(l) => l.id} vazio="Sem locações." colunas={[
        { titulo: 'Moto', render: (l) => `${l.moto.modelo} · ${l.moto.chassi}` },
        { titulo: 'Período', render: (l) => `${data(l.dataInicio)} → ${data(l.dataFim)}` },
        { titulo: 'Valor', render: (l) => brl(l.valorCentavos) },
        { titulo: 'Status', render: (l) => <Status valor={l.status} /> },
        { titulo: 'Pagamento', render: (l) => <Status valor={l.statusPagamento} /> },
      ]} />
      <DecisaoKyc clienteId={id} decisao={decisao} onFechar={() => setDecisao(null)} />
      <Restricao clienteId={id} aberto={restricao} restrito={!p?.listaRestritiva} onFechar={() => setRestricao(false)} />
      <Dialog aberto={!!preview} onFechar={() => setPreview(null)} titulo="Documento" largura="max-w-3xl">
        {preview && <img src={preview} alt="Documento do cliente" className="max-h-[70vh] w-full object-contain" />}
      </Dialog>
    </>
  );
}

function DecisaoKyc({ clienteId, decisao, onFechar }: { clienteId: string; decisao: null | 'APROVADO' | 'REPROVADO'; onFechar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [score, setScore] = useState('');
  const acao = useAcao(() => patch(`/clientes/${clienteId}/kyc`, { decisao, motivo: motivo || undefined, score: score ? Number(score) : undefined }), { sucesso: 'Decisão registrada e cliente notificado', onSucesso: onFechar });
  return (
    <Dialog aberto={!!decisao} onFechar={onFechar} titulo={decisao === 'APROVADO' ? 'Aprovar cadastro' : 'Reprovar cadastro'}>
      <Field label={decisao === 'REPROVADO' ? 'Motivo (obrigatório, enviado ao cliente)' : 'Observação'}><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      <Field label="Score interno (0–1000)" className="mt-3"><Input type="number" min={0} max={1000} value={score} onChange={(e) => setScore(e.target.value)} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button variant={decisao === 'REPROVADO' ? 'danger' : 'default'} loading={acao.isPending} disabled={decisao === 'REPROVADO' && motivo.length < 3} onClick={() => acao.mutate(undefined)}>Confirmar</Button></div>
    </Dialog>
  );
}

function Restricao({ clienteId, aberto, restrito, onFechar }: { clienteId: string; aberto: boolean; restrito: boolean; onFechar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const acao = useAcao(() => patch(`/clientes/${clienteId}/lista-restritiva`, { restrito, motivo }), { sucesso: 'Lista restritiva atualizada', onSucesso: onFechar });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo={restrito ? 'Incluir na lista restritiva' : 'Remover da lista restritiva'}>
      <Field label="Motivo"><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button disabled={motivo.length < 3} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Confirmar</Button></div>
    </Dialog>
  );
}

/** Resumo da prova de vida da selfie: o que o app conferiu antes de tirar a foto. */
function ProvaVidaInfo({ valor }: { valor: unknown }) {
  const r = provaVidaSchema.safeParse(valor);
  if (!r.success) {
    return <span className="mt-0.5 flex items-center gap-1 text-xs text-danger"><ShieldAlert className="h-3.5 w-3.5" aria-hidden /> Sem prova de vida: peça para refazer pelo app</span>;
  }
  const gestos = r.data.desafios.map((d) => INSTRUCAO_DESAFIO[d].toLowerCase()).join(', ');
  return (
    <span className="mt-0.5 flex items-center gap-1 text-xs text-success">
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Prova de vida ok · {gestos} · {Math.round(r.data.duracaoMs / 1000)} s
    </span>
  );
}
