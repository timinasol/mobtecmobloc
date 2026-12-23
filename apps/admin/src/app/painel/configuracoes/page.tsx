'use client';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { normalizarChavePix } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Card, CardTitle, Field, Info, Input, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { patch, post, useAcao, useGet } from '@/hooks/use-api';
import { useAuth } from '@/lib/auth';
import { cn, dataHora } from '@/lib/utils';
import { Integracoes } from './integracoes';
import { Permissoes } from './permissoes';
import { Atividade } from './atividade';
import { rotulo } from '@/lib/rotulos';

interface Config { empresa: { nome: string; cnpj: string; slug: string }; parametros: Record<string, number | boolean | number[] | string>; integracoes: Record<string, string> }
type Aba = 'Parâmetros' | 'Integrações' | 'Usuários' | 'Atividade' | 'Permissões' | 'Contratos' | 'Auditoria';

export default function ConfiguracoesPage() {
  const { tem, pode } = useAuth();
  const abas = ([
    ['Parâmetros', tem('configuracoes.ver')],
    ['Integrações', pode('ADMIN')],
    ['Usuários', tem('usuarios.gerenciar')],
    ['Atividade', tem('auditoria.ver', 'usuarios.gerenciar')],
    ['Permissões', pode('ADMIN')],
    ['Contratos', tem('contratos.templates')],
    ['Auditoria', tem('auditoria.ver')],
  ] as Array<[Aba, boolean]>).filter(([, ok]) => ok).map(([a]) => a);
  const [escolhida, setAba] = useState<Aba | null>(null);
  const aba = escolhida && abas.includes(escolhida) ? escolhida : abas[0];
  const [pessoa, setPessoa] = useState('');
  const verAtividade = (id: string) => { setPessoa(id); setAba('Atividade'); };
  return (
    <>
      <PageHeader titulo="Configurações" />
      <div role="tablist" className="mb-6 flex gap-1 overflow-x-auto rounded-lg border border-border bg-white p-1">
        {abas.map((a) => <button key={a} role="tab" aria-selected={aba === a} onClick={() => setAba(a)} className={cn('min-h-10 flex-1 whitespace-nowrap rounded-md px-4 py-2 text-sm', aba === a && 'bg-brand-blue text-white')}>{a}</button>)}
      </div>
      {aba === 'Parâmetros' && <Parametros />}
      {aba === 'Integrações' && <Integracoes />}
      {aba === 'Permissões' && <Permissoes />}
      {aba === 'Usuários' && <Usuarios onAtividade={verAtividade} />}
      {aba === 'Atividade' && <Atividade usuarioId={pessoa} onUsuario={setPessoa} />}
      {aba === 'Contratos' && <Templates />}
      {aba === 'Auditoria' && <Auditoria />}
    </>
  );
}

function Parametros() {
  const { data } = useGet<Config>('/admin/configuracoes');
  const { tem } = useAuth();
  const [p, setP] = useState<Record<string, string>>({});
  useEffect(() => {
    if (data) setP(Object.fromEntries(Object.entries(data.parametros).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)])));
  }, [data]);
  const salvar = useAcao(() => patch('/admin/configuracoes', {
    toleranciaHoras: Number(p.toleranciaHoras), reservaHoras: Number(p.reservaHoras), bateriaMinima: Number(p.bateriaMinima), rastreadorOnlineHoras: Number(p.rastreadorOnlineHoras),
    slaChamadoHoras: Number(p.slaChamadoHoras), pixExpiraHoras: Number(p.pixExpiraHoras), bloqueioAutomatico: p.bloqueioAutomatico === 'true', kycAutomaticoApp: p.kycAutomaticoApp === 'true', bloqueioAoVencer: p.bloqueioAoVencer === 'true',
    avisoTerminoMinutos: Number(p.avisoTerminoMinutos), toleranciaVencimentoMinutos: Number(p.toleranciaVencimentoMinutos), raioDevolucaoMetros: Number(p.raioDevolucaoMetros),
    checkinQrCode: p.checkinQrCode === 'true', raioCheckinMetros: Number(p.raioCheckinMetros), liberacaoMoto: p.liberacaoMoto === 'CLIENTE' ? 'CLIENTE' : 'EQUIPE',
    lembretesDiasAntes: (p.lembretesDiasAntes ?? '').split(',').filter(Boolean).map(Number),
    reservaAppMinutos: Number(p.reservaAppMinutos), pixChave: p.pixChave ?? '', pixRecebedor: p.pixRecebedor ?? '', pixCidade: p.pixCidade ?? '',
  }), { sucesso: 'Parâmetros salvos (auditado)' });
  const chaveValida = !p.pixChave || !!normalizarChavePix(p.pixChave);
  if (!data) return null;
  const campos: Array<[string, string, string]> = [
    ['toleranciaHoras', 'Tolerância de inadimplência (h)', 'Tempo após o vencimento até o bloqueio automático'],
    ['bloqueioAutomatico', 'Bloqueio automático', 'Bloqueia a moto do cliente em atraso depois da tolerância (só com a moto parada)'],
    ['lembretesDiasAntes', 'Lembretes (dias antes)', 'Separados por vírgula. Ex.: 2,0 = dois dias antes e no dia do vencimento'],
    ['reservaHoras', 'Validade da reserva feita pela equipe (h)', ''],
    ['reservaAppMinutos', 'Prazo para retirar a reserva do app (min)', 'O cliente vê a contagem regressiva; passou do prazo, perde a reserva'],
    ['bateriaMinima', 'Alerta de bateria (%)', ''],
    ['rastreadorOnlineHoras', 'Rastreador online nas últimas (h)', 'Requisito para locar'],
    ['slaChamadoHoras', 'SLA base de chamados (h)', ''],
    ['pixExpiraHoras', 'Validade do PIX (h)', ''],
    ['avisoTerminoMinutos', 'Aviso antes do fim da locação (min)', 'Push e WhatsApp para o cliente renovar ou devolver'],
    ['bloqueioAoVencer', 'Bloquear ao vencer a locação', 'Só bloqueia com a moto parada; em movimento, tenta de novo'],
    ['toleranciaVencimentoMinutos', 'Tolerância após o vencimento (min)', '0 = bloqueia assim que vencer'],
    ['raioDevolucaoMetros', 'Raio do ponto de devolução (m)', 'Distância em que a moto conta como entregue no ponto'],
    ['checkinQrCode', 'Liberação por QR Code', 'Depois da vistoria de entrega, a moto fica bloqueada até alguém ler o QR colado nela'],
    ['liberacaoMoto', 'Quem lê o QR e libera a moto', 'Equipe: só usuário com a permissão "Liberar a moto lendo o QR Code" (Vistorias). Cliente: ele mesmo, pelo app, perto da moto.'],
    ['raioCheckinMetros', 'Distância máxima no check-in do cliente (m)', 'Quando o cliente libera: o celular dele precisa estar a essa distância da moto'],
    ['kycAutomaticoApp', 'Aprovar cadastro do app automaticamente', 'CPF válido, consentimento e selfie com prova de vida. Lista restritiva e reprovados vão para análise.'],
  ];
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardTitle>Regras de negócio</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          {campos.map(([k, rot, dica]) => <Field key={k} label={rot} dica={dica}>{k === 'bloqueioAutomatico' || k === 'kycAutomaticoApp' || k === 'bloqueioAoVencer' || k === 'checkinQrCode' ? <Select value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })}><option value="true">Ligado</option><option value="false">Desligado</option></Select> : k === 'liberacaoMoto' ? <Select value={p[k] ?? 'EQUIPE'} onChange={(e) => setP({ ...p, [k]: e.target.value })}><option value="EQUIPE">Equipe, na vistoria de entrega</option><option value="CLIENTE">Cliente, pelo app</option></Select> : <Input value={p[k] ?? ''} onChange={(e) => setP({ ...p, [k]: e.target.value })} />}</Field>)}
        </div>
        <CardTitle className="mt-6">PIX no app do cliente</CardTitle>
        <p className="mb-3 text-sm text-muted">O app mostra o QR Code e o copia e cola com o valor exato de cada fatura nesta chave. O cliente avisa “Já paguei” e o financeiro confirma no painel.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Chave PIX" erro={chaveValida ? undefined : 'Chave inválida: use CNPJ, CPF, e-mail, celular com DDD ou chave aleatória.'} dica="CNPJ, CPF, e-mail, celular ou chave aleatória.">
            <Input value={p.pixChave ?? ''} onChange={(e) => setP({ ...p, pixChave: e.target.value })} placeholder="40.131.901/0001-37" />
          </Field>
          <Field label="Nome do recebedor (até 25 letras)" dica="Em branco, usa a razão social do contrato.">
            <Input value={p.pixRecebedor ?? ''} maxLength={25} onChange={(e) => setP({ ...p, pixRecebedor: e.target.value })} />
          </Field>
          <Field label="Cidade do recebedor (até 15 letras)" dica="Em branco, usa a cidade do contrato.">
            <Input value={p.pixCidade ?? ''} maxLength={15} onChange={(e) => setP({ ...p, pixCidade: e.target.value })} />
          </Field>
        </div>
        {tem('configuracoes.editar') ? <Button className="mt-4" loading={salvar.isPending} disabled={!chaveValida} onClick={() => salvar.mutate(undefined)}>Salvar</Button> : <p className="mt-4 text-xs text-muted">Seu perfil pode ver, mas não alterar estes parâmetros.</p>}
      </Card>
      <Card>
        <CardTitle>Empresa</CardTitle>
        <dl className="grid gap-3"><Info rotulo="Nome">{data.empresa.nome}</Info><Info rotulo="CNPJ">{data.empresa.cnpj}</Info><Info rotulo="Código no app">{data.empresa.slug}</Info></dl>
        <CardTitle className="mt-6">Integrações</CardTitle>
        <dl className="grid gap-2">{Object.entries(data.integracoes).map(([k, v]) => <Info key={k} rotulo={NOME_INTEGRACAO[k] ?? k}><Badge tom={SIMULADO.has(v) ? 'amarelo' : 'verde'}>{VALOR_INTEGRACAO[v] ?? v}</Badge></Info>)}</dl>
        <p className="mt-3 text-xs text-muted">“Simulado” quer dizer que ainda não há chave configurada. Configure na aba Integrações.</p>
      </Card>
    </div>
  );
}

const NOME_INTEGRACAO: Record<string, string> = { rastreamento: 'Rastreamento', pagamentos: 'Pagamentos', assinatura: 'Assinatura de contrato', armazenamento: 'Armazenamento', notificacoes: 'Notificações' };
const VALOR_INTEGRACAO: Record<string, string> = { mock: 'Simulado', log: 'Simulado', memory: 'Em memória (teste)', interno: 'No próprio app', real: 'Ativo', traccar: 'Traccar', pagarme: 'Pagar.me', clicksign: 'Clicksign', s3: 'S3', local: 'Disco do servidor' };
const SIMULADO = new Set(['mock', 'log', 'memory']);

interface Usuario { id: string; nome: string; email: string; role: string; ativo: boolean; createdAt: string }
function Usuarios({ onAtividade }: { onAtividade: (id: string) => void }) {
  const { data, isLoading } = useGet<{ data: Usuario[] }>('/usuarios', { pageSize: 100 });
  const [novo, setNovo] = useState(false);
  const alternar = useAcao((u: Usuario) => patch(`/usuarios/${u.id}`, { ativo: !u.ativo }), { sucesso: 'Usuário atualizado' });
  const trocarPerfil = useAcao((x: { id: string; role: string }) => patch(`/usuarios/${x.id}`, { role: x.role }), { sucesso: 'Perfil alterado' });
  return (
    <>
      <div className="mb-4 flex justify-end"><Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Novo usuário</Button></div>
      <Tabela carregando={isLoading} linhas={data?.data} chave={(u) => u.id} colunas={[
        { titulo: 'Nome', render: (u) => u.nome },
        { titulo: 'E-mail', render: (u) => u.email },
        { titulo: 'Perfil', render: (u) => <Select className="h-8 w-40" value={u.role} onChange={(e) => trocarPerfil.mutate({ id: u.id, role: e.target.value })}>{['ADMIN', 'FINANCEIRO', 'OPERACAO', 'ATENDIMENTO', 'VISTORIADOR'].map((r) => <option key={r} value={r}>{rotulo(r)}</option>)}{u.role === 'SUPER_ADMIN' && <option>SUPER_ADMIN</option>}</Select> },
        { titulo: 'Situação', render: (u) => <Badge tom={u.ativo ? 'verde' : 'neutro'}>{u.ativo ? 'ativo' : 'inativo'}</Badge> },
        { titulo: '', render: (u) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => onAtividade(u.id)}>Ver atividade</Button><Button size="sm" variant="ghost" onClick={() => alternar.mutate(u)}>{u.ativo ? 'Desativar' : 'Ativar'}</Button></div> },
      ]} />
      <NovoUsuario aberto={novo} onFechar={() => setNovo(false)} />
    </>
  );
}

function NovoUsuario({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const [f, setF] = useState({ nome: '', email: '', senha: '', role: 'ATENDIMENTO' });
  const acao = useAcao(() => post('/usuarios', f), { sucesso: 'Usuário criado', onSucesso: onFechar });
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Novo usuário interno">
      <div className="grid gap-3">
        <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Senha inicial (mín. 8)"><Input type="password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} /></Field>
        <Field label="Perfil"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{['ADMIN', 'FINANCEIRO', 'OPERACAO', 'ATENDIMENTO', 'VISTORIADOR'].map((r) => <option key={r} value={r}>{rotulo(r)}</option>)}</Select></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button loading={acao.isPending} onClick={() => acao.mutate(undefined)}>Criar</Button></div>
    </Dialog>
  );
}

function DadosLocadora() {
  const { data } = useGet<Config>('/admin/configuracoes');
  const { tem } = useAuth();
  const [f, setF] = useState({ contratoRazaoSocial: '', contratoEndereco: '', contratoCidade: '', contratoContato: '', reposicao: '', contratoLimiteRoubo: '' });
  useEffect(() => {
    if (!data) return;
    const p = data.parametros;
    setF({
      contratoRazaoSocial: String(p.contratoRazaoSocial ?? ''), contratoEndereco: String(p.contratoEndereco ?? ''), contratoCidade: String(p.contratoCidade ?? ''),
      contratoContato: String(p.contratoContato ?? ''), contratoLimiteRoubo: String(p.contratoLimiteRoubo ?? ''),
      reposicao: (Number(p.contratoValorReposicaoCentavos ?? 0) / 100).toFixed(2).replace('.', ','),
    });
  }, [data]);
  const centavos = Math.round(Number(f.reposicao.replace(/\./g, '').replace(',', '.')) * 100);
  const salvar = useAcao(() => patch('/admin/configuracoes', {
    contratoRazaoSocial: f.contratoRazaoSocial, contratoEndereco: f.contratoEndereco, contratoCidade: f.contratoCidade,
    contratoContato: f.contratoContato, contratoLimiteRoubo: f.contratoLimiteRoubo, contratoValorReposicaoCentavos: Number.isFinite(centavos) ? centavos : 0,
  }), { sucesso: 'Dados do contrato salvos' });
  if (!data) return null;
  const pode = tem('configuracoes.editar');
  const campo = (k: keyof typeof f, rot: string, dica = '', ph = '') => (
    <Field label={rot} dica={dica}><Input value={f[k]} placeholder={ph} disabled={!pode} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  );
  return (
    <Card className="mb-6">
      <CardTitle>Dados da locadora no contrato</CardTitle>
      <p className="mb-4 text-sm text-muted">Entram no preâmbulo, no foro e no Anexo I. Valem para os próximos contratos gerados.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {campo('contratoRazaoSocial', 'Razão social', `Vazio: usa “${data.empresa.nome}”`, 'MOBTEC LTDA')}
        {campo('contratoEndereco', 'Endereço da sede', '', 'Praça Manoel Bonito nº 164, Centro, Araguari-MG, CEP 38.440-076')}
        {campo('contratoCidade', 'Cidade do foro e da assinatura', '', 'Araguari/MG')}
        {campo('contratoContato', 'Contato de suporte (Anexo I)', '', 'WhatsApp (34) 99807-0274')}
        {campo('reposicao', 'Valor de reposição do equipamento (R$)', 'Usado em furto, roubo ou não devolução', '10.999,00')}
        {campo('contratoLimiteRoubo', 'Limite em caso de roubo (cláusula 8.5)', 'Ex.: “R$ 2.000,00” ou “20% do valor de reposição”. Vazio: a frase não entra.')}
      </div>
      {pode ? <Button className="mt-4" loading={salvar.isPending} onClick={() => salvar.mutate(undefined)}>Salvar dados do contrato</Button> : <p className="mt-4 text-xs text-muted">Seu perfil pode ver, mas não alterar estes dados.</p>}
    </Card>
  );
}

interface Template { id: string; nome: string; tipo: string; versao: number; conteudo: string; ativo: boolean; createdAt: string }
function Templates() {
  const { data } = useGet<Template[]>('/contratos/templates');
  const [editar, setEditar] = useState<Template | null>(null);
  const [conteudo, setConteudo] = useState('');
  const publicar = useAcao(() => post('/contratos/templates', { nome: editar!.nome, tipo: editar!.tipo, conteudo }), { sucesso: 'Nova versão publicada', onSucesso: () => setEditar(null) });
  return (
    <>
      <DadosLocadora />
      <details className="mb-4 rounded-lg border border-border bg-white p-3 text-sm">
        <summary className="min-h-8 cursor-pointer font-medium text-brand-navy">Como escrever o modelo</summary>
        <p className="mt-2 text-muted">Linha com <code># </code> vira título, <code>## </code> vira cláusula, <code>| campo | valor |</code> vira tabela, <code>---</code> começa nova página e <code>**texto**</code> fica em negrito. <code>{'{{?variavel}}'}</code> some quando vazia.</p>
        <p className="mt-2 break-words font-mono text-xs text-muted">{'{{empresa.razaoSocial}} {{empresa.cnpj}} {{empresa.qualificacao}} {{empresa.foro}} {{empresa.localData}} {{empresa.contato}} {{contrato.valorReposicao}} {{contrato.clausulaRoubo}} {{contrato.tabelaPlanos}} {{cliente.nome}} {{cliente.cpf}} {{cliente.nascimento}} {{cliente.endereco}} {{cliente.bairro}} {{cliente.cep}} {{cliente.cidade}} {{cliente.email}} {{cliente.whatsapp}} {{moto.nome}} {{moto.chassi}} {{moto.numeroMotor}} {{moto.marca}} {{moto.modelo}} {{moto.cor}} {{moto.ano}} {{plano.nome}} {{plano.duracao}} {{locacao.numero}} {{locacao.modalidade}} {{locacao.valor}} {{locacao.caucao}} {{locacao.dataInicio}} {{locacao.dataFim}} {{locacao.localRetirada}} {{locacao.observacoes}} {{data.hoje}} {{data.extenso}}'}</p>
      </details>
      <Tabela linhas={data} chave={(t) => t.id} colunas={[
        { titulo: 'Template', render: (t) => t.nome },
        { titulo: 'Tipo', render: (t) => rotulo(t.tipo) },
        { titulo: 'Versão', render: (t) => `v${t.versao}` },
        { titulo: 'Situação', render: (t) => <Badge tom={t.ativo ? 'verde' : 'neutro'}>{t.ativo ? 'em uso' : 'histórico'}</Badge> },
        { titulo: 'Criado', render: (t) => dataHora(t.createdAt) },
        { titulo: '', render: (t) => t.ativo && <Button size="sm" variant="outline" onClick={() => { setEditar(t); setConteudo(t.conteudo); }}>Nova versão</Button> },
      ]} />
      <Dialog aberto={!!editar} onFechar={() => setEditar(null)} titulo={`Nova versão · ${editar?.nome}`} largura="max-w-3xl">
        <Textarea className="min-h-[50vh] font-mono text-xs" value={conteudo} onChange={(e) => setConteudo(e.target.value)} />
        <p className="mt-2 text-xs text-muted">Contratos já gerados mantêm a versão com que foram assinados.</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setEditar(null)}>Cancelar</Button><Button loading={publicar.isPending} onClick={() => publicar.mutate(undefined)}>Publicar v{(editar?.versao ?? 0) + 1}</Button></div>
      </Dialog>
    </>
  );
}

interface Log { id: string; acao: string; entidade: string; entidadeId: string; criadoEm: string; ip: string | null; usuario: { nome: string; role: string } | null; antes: unknown; depois: unknown }
function Auditoria() {
  const [f, setF] = useState({ acao: '', entidade: '', page: 1 });
  const { data, isLoading } = useGet<{ data: Log[]; meta: { page: number; pageSize: number; total: number; totalPages: number } }>('/admin/auditoria', f);
  const [sel, setSel] = useState<Log | null>(null);
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Input placeholder="Filtrar ação (ex.: BLOQUEIO)" value={f.acao} onChange={(e) => setF({ ...f, acao: e.target.value, page: 1 })} />
        <Select value={f.entidade} onChange={(e) => setF({ ...f, entidade: e.target.value, page: 1 })}><option value="">Todas as entidades</option>{['Moto', 'Locacao', 'Pagamento', 'ClienteProfile', 'Contrato', 'Vistoria', 'Plano', 'Tenant', 'User', 'Geofence', 'Documento'].map((e) => <option key={e}>{e}</option>)}</Select>
      </div>
      <Tabela carregando={isLoading} linhas={data?.data} chave={(l) => l.id} onClick={setSel} colunas={[
        { titulo: 'Quando', render: (l) => dataHora(l.criadoEm) },
        { titulo: 'Ação', render: (l) => <span className="font-mono text-xs">{l.acao}</span> },
        { titulo: 'Entidade', render: (l) => `${l.entidade} · ${l.entidadeId.slice(-8)}` },
        { titulo: 'Usuário', render: (l) => l.usuario ? `${l.usuario.nome} (${rotulo(l.usuario.role)})` : 'Sistema' },
        { titulo: 'IP', render: (l) => l.ip ?? '—' },
      ]} />
      <Paginacao meta={data?.meta} onPage={(page) => setF({ ...f, page })} />
      <Dialog aberto={!!sel} onFechar={() => setSel(null)} titulo={sel?.acao ?? ''} largura="max-w-3xl">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><p className="mb-1 text-xs font-semibold text-muted">ANTES</p><pre className="max-h-[50vh] overflow-auto rounded bg-bg p-3 text-xs">{JSON.stringify(sel?.antes, null, 2)}</pre></div>
          <div><p className="mb-1 text-xs font-semibold text-muted">DEPOIS</p><pre className="max-h-[50vh] overflow-auto rounded bg-bg p-3 text-xs">{JSON.stringify(sel?.depois, null, 2)}</pre></div>
        </div>
      </Dialog>
    </>
  );
}
