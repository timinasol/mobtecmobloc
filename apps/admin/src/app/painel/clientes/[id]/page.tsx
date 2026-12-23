'use client';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, FileImage, Hotel, KeyRound, MessageCircle, Send, ShieldCheck, ShieldAlert, Trash2, Upload, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { conferenciaPresencialSchema, INSTRUCAO_DESAFIO, provaVidaSchema } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { MotoNome } from '@/components/moto';
import { Dialog } from '@/components/ui/dialog';
import { Card, CardTitle, Field, Info, Input, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { CapturaDocumento } from '@/components/captura-documento';
import { Status } from '@/components/status';
import { del, patch, post, useAcao, useGet } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { lerLinkAcesso } from '@/lib/link-acesso';
import { brl, data } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

interface Ficha {
  id: string; nome: string; email: string; cpf: string | null; telefone: string | null; createdAt: string;
  clienteProfile: { statusKyc: string; motivoReprovacao: string | null; score: number; listaRestritiva: boolean; motivoRestricao: string | null; logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null; cnhNumero: string | null; dataNascimento: string | null; consentimentoLgpdEm: string | null } | null;
  documentos: Array<{ id: string; tipo: string; createdAt: string; mimeType: string; provaVida: unknown }>;
  locacoes: Array<{ id: string; status: string; statusPagamento: string; dataInicio: string; dataFim: string; valorCentavos: number; moto: { nome: string; cor: string; chassi: string; modelo: string } }>;
  financeiro: Array<{ status: string; _sum: { valorCentavos: number | null }; _count: number }>;
}

export default function ClienteFicha({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { tem } = useAuth();
  const { data: c } = useGet<Ficha>(`/clientes/${id}`);
  const [decisao, setDecisao] = useState<null | 'APROVADO' | 'REPROVADO'>(null);
  const [restricao, setRestricao] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [excluir, setExcluir] = useState(false);
  if (!c) return null;
  const p = c.clienteProfile;

  async function verDocumento(docId: string) {
    const blob = await api<Blob>(`/clientes/${id}/documentos/${docId}`, { raw: true });
    setPreview(URL.createObjectURL(blob));
  }

  return (
    <>
      <PageHeader titulo={c.nome} descricao={`Cliente desde ${data(c.createdAt)}`} acoes={(tem('clientes.analisar') || tem('clientes.excluir')) && (
        <>
          {tem('clientes.analisar') && (
            <>
              <Button variant="outline" onClick={() => setDecisao('REPROVADO')}>Reprovar KYC</Button>
              <Button onClick={() => setDecisao('APROVADO')}>Aprovar KYC</Button>
              {tem('clientes.lista_restritiva') && <Button variant="ghost" onClick={() => setRestricao(true)}>{p?.listaRestritiva ? 'Remover da lista restritiva' : 'Lista restritiva'}</Button>}
            </>
          )}
          {tem('clientes.excluir') && <Button variant="ghost" className="text-danger" onClick={() => setExcluir(true)}><Trash2 className="h-4 w-4" aria-hidden /> Excluir cliente</Button>}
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
          <p className="mt-3 text-sm">{enderecoTexto(p) ?? <span className="text-muted">Endereço não informado</span>}</p>
          {p?.motivoReprovacao && <p className="mt-3 rounded bg-red-50 p-2 text-sm text-danger">Reprovado: {p.motivoReprovacao}</p>}
          {p?.listaRestritiva && <p className="mt-3 rounded bg-red-50 p-2 text-sm text-danger">Lista restritiva: {p.motivoRestricao}</p>}
        </Card>
        <Card>
          <CardTitle>Verificação de identidade</CardTitle>
          <p className="mb-3 text-xs text-muted">Selfie com prova de vida feita no app, ou tirada no balcão pela equipe. Compare o rosto e os dados antes de aprovar. Arquivos criptografados; cada visualização fica na auditoria.</p>
          {c.documentos.length ? c.documentos.map((d) => (
            <button key={d.id} onClick={() => verDocumento(d.id)} className="mb-2 flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left text-sm hover:bg-bg">
              <FileImage className="h-5 w-5 text-brand-blue" aria-hidden />
              <span className="flex flex-col">
                {rotulo(d.tipo)}
                {d.tipo === 'SELFIE' && <ProvaVidaInfo valor={d.provaVida} />}
              </span>
              <span className="ml-auto text-xs text-muted">{data(d.createdAt)}</span>
            </button>
          )) : <p className="text-sm text-muted">Nenhum documento enviado.</p>}
          {tem('clientes.cadastrar') && <EnviarDocumento clienteId={id} />}
        </Card>
        <Card>
          <CardTitle>Financeiro</CardTitle>
          {c.financeiro.map((f) => <div key={f.status} className="flex justify-between py-1 text-sm"><Status valor={f.status} /> <span>{f._count} · {brl(f._sum.valorCentavos)}</span></div>)}
          {!c.financeiro.length && <p className="text-sm text-muted">Sem faturas.</p>}
        </Card>
      </div>
      {(tem('clientes.cadastrar') || tem('clientes.trocar_senha')) && <AcessoApp clienteId={id} nome={c.nome} telefone={c.telefone} podeEnviar={tem('clientes.cadastrar')} podeSenha={tem('clientes.trocar_senha')} />}
      {tem('clientes.convenio') && <ConvenioCliente clienteId={id} />}
      <CardTitle className="mt-6">Locações</CardTitle>
      <Tabela linhas={c.locacoes} chave={(l) => l.id} vazio="Sem locações." colunas={[
        { titulo: 'Moto', render: (l) => <MotoNome moto={l.moto} /> },
        { titulo: 'Período', render: (l) => `${data(l.dataInicio)} → ${data(l.dataFim)}` },
        { titulo: 'Valor', render: (l) => brl(l.valorCentavos) },
        { titulo: 'Status', render: (l) => <Status valor={l.status} /> },
        { titulo: 'Pagamento', render: (l) => <Status valor={l.statusPagamento} /> },
      ]} />
      <ExcluirCliente clienteId={id} nome={c.nome} aberto={excluir} onFechar={() => setExcluir(false)} />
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
  const presencial = conferenciaPresencialSchema.safeParse(valor);
  if (presencial.success) {
    return (
      <span className="mt-0.5 flex items-center gap-1 text-xs text-success">
        <UserCheck className="h-3.5 w-3.5" aria-hidden /> Conferida em pessoa por {presencial.data.conferidoPorNome} · {data(presencial.data.conferidoEm)}
      </span>
    );
  }
  const r = provaVidaSchema.safeParse(valor);
  if (!r.success) {
    return <span className="mt-0.5 flex items-center gap-1 text-xs text-danger"><ShieldAlert className="h-3.5 w-3.5" aria-hidden /> Sem prova de vida: refaça pelo app ou tire no balcão</span>;
  }
  const gestos = r.data.desafios.map((d) => INSTRUCAO_DESAFIO[d].toLowerCase()).join(', ');
  return (
    <span className="mt-0.5 flex items-center gap-1 text-xs text-success">
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Prova de vida ok · {gestos} · {Math.round(r.data.duracaoMs / 1000)} s
    </span>
  );
}

const TIPOS_DOCUMENTO = [
  { valor: 'SELFIE', rotulo: 'Selfie (tirada agora, com o cliente presente)' },
  { valor: 'CNH', rotulo: 'CNH' },
  { valor: 'RG_FRENTE', rotulo: 'RG (frente)' },
  { valor: 'RG_VERSO', rotulo: 'RG (verso)' },
  { valor: 'COMPROVANTE_RESIDENCIA', rotulo: 'Comprovante de residência' },
  { valor: 'OUTRO', rotulo: 'Outro' },
];

/** Envio de documento pela equipe (atendimento no balcão). Substitui o anterior do mesmo tipo. */
function EnviarDocumento({ clienteId }: { clienteId: string }) {
  const [tipo, setTipo] = useState('SELFIE');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const enviar = useAcao(
    () => {
      const form = new FormData();
      form.append('file', arquivo!);
      return api<{ kycAprovado: boolean }>(`/clientes/${clienteId}/documentos`, { method: 'POST', form, query: { tipo } });
    },
    {
      invalidar: [[`/clientes/${clienteId}`]],
      onSucesso: (r) => {
        toast.success(r.kycAprovado ? 'Documento enviado. Cadastro aprovado' : 'Documento enviado');
        setArquivo(null);
      },
    },
  );
  return (
    <div className="mt-4 border-t border-border pt-4">
      <p className="mb-3 text-sm font-medium">Enviar documento</p>
      <div className="grid gap-3">
        <Field label="Tipo"><Select value={tipo} onChange={(e) => { setTipo(e.target.value); setArquivo(null); }} className="min-h-11">{TIPOS_DOCUMENTO.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}</Select></Field>
        <CapturaDocumento selfie={tipo === 'SELFIE'} arquivo={arquivo} onChange={setArquivo} />
        {tipo === 'SELFIE' && <p className="text-xs text-muted">Fica registrado que você conferiu o rosto em pessoa.</p>}
        <Button className="min-h-11" disabled={!arquivo} loading={enviar.isPending} onClick={() => enviar.mutate(undefined)}><Upload className="h-4 w-4" aria-hidden /> Enviar documento</Button>
      </div>
    </div>
  );
}

/** Link para o cliente criar a senha do app. A equipe só vê o link enquanto o cliente cadastrado no painel não criou a senha. */
function AcessoApp({ clienteId, nome, telefone, podeEnviar, podeSenha }: { clienteId: string; nome: string; telefone: string | null; podeEnviar: boolean; podeSenha: boolean }) {
  const [link, setLink] = useState<string | null>(null);
  const [senha, setSenha] = useState(false);
  useEffect(() => setLink(lerLinkAcesso(clienteId)), [clienteId]);
  const reenviar = useAcao(() => post<{ ok: true; linkAcesso: string | null }>(`/clientes/${clienteId}/enviar-acesso`), {
    sucesso: 'Link enviado por e-mail e WhatsApp',
    invalidar: [[`/clientes/${clienteId}`]],
    onSucesso: (r) => setLink(r.linkAcesso),
  });
  const fone = (telefone ?? '').replace(/\D/g, '');
  const whatsapp = link && fone ? `https://wa.me/55${fone}?text=${encodeURIComponent(`Olá! Crie sua senha do app Mobloc por este link (vale 7 dias): ${link}`)}` : null;
  return (
    <Card className="mt-6">
      <CardTitle>Acesso ao app</CardTitle>
      <p className="text-sm text-muted">O cliente entra no app com CPF ou e-mail e a senha que ele mesmo cria pelo link de acesso.</p>
      {link && (
        <div className="mt-3 grid gap-2">
          <Field label="Link de primeiro acesso" dica="Vale 7 dias e para de funcionar depois que o cliente cria a senha.">
            <Input readOnly value={link} onFocus={(e) => e.target.select()} className="min-h-11 font-mono text-xs" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => { void navigator.clipboard.writeText(link); toast.success('Link copiado'); }}><Copy className="h-4 w-4" aria-hidden /> Copiar link</Button>
            {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-white px-4 text-sm font-medium hover:bg-bg"><MessageCircle className="h-4 w-4" aria-hidden /> Abrir no WhatsApp</a>}
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {podeEnviar && <Button variant={link ? 'ghost' : 'outline'} className="min-h-11" loading={reenviar.isPending} onClick={() => reenviar.mutate(undefined)}><Send className="h-4 w-4" aria-hidden /> Reenviar link de acesso</Button>}
        {podeSenha && <Button variant="outline" className="min-h-11" onClick={() => setSenha(true)}><KeyRound className="h-4 w-4" aria-hidden /> Definir nova senha</Button>}
      </div>
      {senha && <NovaSenhaDialog clienteId={clienteId} nome={nome} onFechar={() => setSenha(false)} />}
    </Card>
  );
}

/** Senha fácil de ditar no balcão: sem letras e números que se confundem (0/O, 1/l/I). */
function gerarSenha(): string {
  const letras = 'abcdefghjkmnpqrstuvwxyz';
  const numeros = '23456789';
  const aleatorio = (fonte: string) => fonte[crypto.getRandomValues(new Uint32Array(1))[0]! % fonte.length];
  return Array.from({ length: 5 }, () => aleatorio(letras)).join('') + Array.from({ length: 3 }, () => aleatorio(numeros)).join('');
}

function NovaSenhaDialog({ clienteId, nome, onFechar }: { clienteId: string; nome: string; onFechar: () => void }) {
  const [novaSenha, setNovaSenha] = useState('');
  const [tocado, setTocado] = useState(false);
  const curta = novaSenha.length < 8;
  const acao = useAcao(() => post(`/clientes/${clienteId}/senha`, { novaSenha }), { sucesso: 'Senha alterada. Passe a nova senha ao cliente.', onSucesso: onFechar });
  return (
    <Dialog aberto onFechar={onFechar} titulo={`Nova senha de ${nome}`}>
      <p className="text-sm text-muted">O cliente passa a entrar no Mobloc (/app) com esta senha. Links antigos de criar ou redefinir senha deixam de valer.</p>
      <Field label="Nova senha" className="mt-3" erro={tocado && curta ? 'Use ao menos 8 caracteres.' : undefined} dica="Pelo menos 8 caracteres. O cliente pode trocar depois em Perfil.">
        <div className="flex gap-2">
          <Input value={novaSenha} autoComplete="off" spellCheck={false} className="min-h-11 min-w-0 flex-1 font-mono" onChange={(e) => { setNovaSenha(e.target.value); setTocado(false); }} onBlur={() => setTocado(novaSenha.length > 0)} />
          <Button variant="outline" className="min-h-11" onClick={() => { setNovaSenha(gerarSenha()); setTocado(false); }}>Gerar</Button>
        </div>
      </Field>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {novaSenha && !curta && <Button variant="ghost" className="mr-auto min-h-11" onClick={() => { void navigator.clipboard.writeText(novaSenha); toast.success('Senha copiada'); }}><Copy className="h-4 w-4" aria-hidden /> Copiar</Button>}
        <Button variant="outline" className="min-h-11" onClick={onFechar}>Cancelar</Button>
        <Button className="min-h-11 whitespace-nowrap" disabled={curta} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Salvar senha</Button>
      </div>
    </Dialog>
  );
}

function enderecoTexto(p: { logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null } | null | undefined): string | null {
  if (!p) return null;
  const rua = [p.logradouro, p.numero].filter(Boolean).join(', ');
  const cidade = [p.cidade, p.uf].filter(Boolean).join('/');
  const partes = [rua, p.bairro, cidade, p.cep].filter((x): x is string => !!x);
  return partes.length ? partes.join(' — ') : null;
}

function ExcluirCliente({ clienteId, nome, aberto, onFechar }: { clienteId: string; nome: string; aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [digitado, setDigitado] = useState('');
  const acao = useAcao(() => del(`/clientes/${clienteId}`, { confirmar: true }), { sucesso: 'Cliente excluído', invalidar: [['/clientes']], onSucesso: () => router.push('/painel/clientes') });
  const confere = digitado.trim().toLowerCase() === nome.trim().toLowerCase();
  return (
    <Dialog aberto={aberto} onFechar={() => { setDigitado(''); onFechar(); }} titulo={`Excluir ${nome}?`}>
      <div className="grid gap-2 text-sm text-muted">
        <p>Apaga nome, CPF, e-mail, telefone, endereço, selfie e documentos. A pessoa perde o acesso à Área do cliente e pode se cadastrar de novo com o mesmo CPF.</p>
        <p>Locações, pagamentos e contratos continuam no Financeiro, sem os dados pessoais, como a lei exige. Não dá para desfazer.</p>
        <p>Só funciona sem locação em andamento, reserva ativa ou cobrança em aberto.</p>
      </div>
      <Field label={`Digite o nome do cliente para confirmar: ${nome}`} className="mt-4"><Input value={digitado} onChange={(e) => setDigitado(e.target.value)} autoComplete="off" /></Field>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={() => { setDigitado(''); onFechar(); }}>Voltar</Button>
        <Button variant="danger" disabled={!confere} loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Excluir cliente</Button>
      </div>
    </Dialog>
  );
}

interface AcessoConvenio { id: string; validoAte: string; origem: string; convenio: { id: string; nome: string } }

/** Hóspede de hotel parceiro: a equipe libera os planos exclusivos até o check-out (ou tira o acesso). */
function ConvenioCliente({ clienteId }: { clienteId: string }) {
  const acessos = useGet<AcessoConvenio[]>('/convenios/acessos', { clienteId });
  const convenios = useGet<Array<{ id: string; nome: string; ativo: boolean }>>('/convenios');
  const ativos = convenios.data?.filter((c) => c.ativo) ?? [];
  const [convenioId, setConvenioId] = useState('');
  const [checkout, setCheckout] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const liberar = useAcao(() => post('/convenios/acessos', { clienteId, convenioId: convenioId || ativos[0]?.id, validoAte: `${checkout}T23:59:59-03:00` }), { sucesso: 'Planos do convênio liberados' });
  const revogar = useAcao((acessoId: string) => post(`/convenios/acessos/${acessoId}/revogar`), { sucesso: 'Acesso retirado' });
  if (!convenios.data?.length) return null;
  return (
    <Card className="mt-6">
      <CardTitle className="flex items-center gap-2"><Hotel className="h-4 w-4" aria-hidden /> Convênio (hóspede)</CardTitle>
      {!!acessos.data?.length && (
        <ul className="mb-3 divide-y divide-border rounded-lg border border-border">
          {acessos.data.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <span className="flex-1">Planos <strong>{a.convenio.nome}</strong> liberados até {data(a.validoAte)} <span className="text-muted">({a.origem === 'CODIGO' ? 'código da recepção' : 'liberado pela equipe'})</span></span>
              <Button variant="ghost" className="text-danger" loading={revogar.isPending && revogar.variables === a.id} onClick={() => revogar.mutate(a.id)}>Tirar acesso</Button>
            </li>
          ))}
        </ul>
      )}
      {!!ativos.length && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Convênio" className="min-w-48 flex-1">
            <Select value={convenioId || ativos[0]?.id} onChange={(e) => setConvenioId(e.target.value)}>
              {ativos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </Field>
          <Field label="Válido até (check-out)"><Input type="date" min={new Date().toISOString().slice(0, 10)} value={checkout} onChange={(e) => setCheckout(e.target.value)} /></Field>
          <Button loading={liberar.isPending} disabled={!checkout} onClick={() => liberar.mutate(undefined)}>Liberar planos</Button>
        </div>
      )}
    </Card>
  );
}
