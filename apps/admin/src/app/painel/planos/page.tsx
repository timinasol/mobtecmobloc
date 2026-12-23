'use client';
import { useState } from 'react';
import { Hotel, Plus, Printer, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Card, CardTitle, Field, Input, PageHeader, Select } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { Badge } from '@/components/ui/primitives';
import { del, patch, post, put, useAcao, useGet } from '@/hooks/use-api';
import { useAuth } from '@/lib/auth';
import { brl, data as dataBr, reaisParaCentavos } from '@/lib/utils';
import { mascaraMoeda, rotuloDuracaoPlano } from '@mobloc/shared';
import { rotulo } from '@/lib/rotulos';

interface Plano { id: string; nome: string; tipo: string; duracaoDias: number; duracaoHoras: number | null; valorCentavos: number; caucaoCentavos: number; franquiaKm: number | null; ativo: boolean; visivelCliente: boolean; convenioId: string | null }
interface Convenio { id: string; nome: string; descricao: string | null; ativo: boolean; planos: number; acessosValidos: number }
const DIAS: Record<string, number> = { DIARIO: 1, SEMANAL: 7, QUINZENAL: 15, MENSAL: 30, PERSONALIZADO: 10 };

export default function PlanosPage() {
  const { data, isLoading } = useGet<Plano[]>('/planos', { incluirInativos: true });
  const convenios = useGet<Convenio[]>('/convenios');
  const [editar, setEditar] = useState<Plano | 'novo' | null>(null);
  const nomeConvenio = (id: string | null) => convenios.data?.find((c) => c.id === id)?.nome;
  return (
    <>
      <PageHeader titulo="Planos e preços" descricao="Alterações de valores ficam registradas na auditoria" acoes={<Button onClick={() => setEditar('novo')}><Plus className="h-4 w-4" /> Novo plano</Button>} />
      <Tabela carregando={isLoading} linhas={data} chave={(p) => p.id} onClick={setEditar} colunas={[
        { titulo: 'Nome', render: (p) => p.nome },
        { titulo: 'Tipo', render: (p) => rotulo(p.tipo) },
        { titulo: 'Duração', render: (p) => rotuloDuracaoPlano(p) },
        { titulo: 'Valor', render: (p) => brl(p.valorCentavos) },
        { titulo: 'Caução', render: (p) => brl(p.caucaoCentavos) },
        { titulo: 'Franquia', render: (p) => (p.franquiaKm ? `${p.franquiaKm} km` : 'livre') },
        { titulo: 'Situação', render: (p) => <div className="flex flex-wrap gap-1"><Badge tom={p.ativo ? 'verde' : 'neutro'}>{p.ativo ? 'Ativo' : 'Inativo'}</Badge>{!p.visivelCliente && <Badge tom="neutro">Só equipe</Badge>}{p.convenioId && <Badge tom="azul">Hóspedes {nomeConvenio(p.convenioId) ?? 'convênio'}</Badge>}</div> },
      ]} />
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <CaucaoCard planos={data ?? []} />
        <ConveniosCard convenios={convenios.data ?? []} carregando={convenios.isLoading} />
      </div>
      {editar && <PlanoDialog plano={editar === 'novo' ? null : editar} convenios={convenios.data ?? []} onFechar={() => setEditar(null)} />}
    </>
  );
}

/** Caução obrigatória: um valor e os planos que exigem; os demais ficam sem caução. */
function CaucaoCard({ planos }: { planos: Plano[] }) {
  const ativos = planos.filter((p) => p.ativo);
  const valorAtual = ativos.find((p) => p.caucaoCentavos > 0)?.caucaoCentavos ?? 0;
  const [valor, setValor] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string> | null>(null);
  const sel = marcados ?? new Set(ativos.filter((p) => p.caucaoCentavos > 0).map((p) => p.id));
  const v = valor ?? (valorAtual ? (valorAtual / 100).toFixed(2).replace('.', ',') : '');
  const salvar = useAcao(() => put('/planos/caucao', { valorCentavos: reaisParaCentavos(v || '0'), planoIds: [...sel] }), {
    sucesso: 'Caução atualizada',
    onSucesso: () => {
      setValor(null);
      setMarcados(null);
    },
  });
  const valorInvalido = !!sel.size && reaisParaCentavos(v || '0') <= 0;
  return (
    <Card>
      <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" aria-hidden /> Caução obrigatória</CardTitle>
      <p className="mb-3 text-sm text-muted">Valor cobrado junto do 1º pagamento e devolvido na devolução da moto (menos avarias). Marque os planos que exigem.</p>
      <Field label="Valor da caução (R$)" erro={valorInvalido ? 'Informe o valor da caução.' : undefined}>
        <Input value={v} onChange={(e) => setValor(mascaraMoeda(e.target.value))} placeholder="300,00" inputMode="numeric" className="max-w-40" />
      </Field>
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-medium">Planos com caução</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {ativos.map((p) => (
            <label key={p.id} className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" checked={sel.has(p.id)} onChange={(e) => {
                const n = new Set(sel);
                if (e.target.checked) n.add(p.id);
                else n.delete(p.id);
                setMarcados(n);
              }} />
              {p.nome} <span className="text-muted">· {brl(p.valorCentavos)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-2 text-xs text-muted">Locações já abertas não mudam. Vale para as próximas.</p>
      <div className="mt-3 flex justify-end"><Button loading={salvar.isPending} disabled={valorInvalido} onClick={() => salvar.mutate(undefined)}>Salvar caução</Button></div>
    </Card>
  );
}

/** Convênios (ex.: Palace Hotel): planos exclusivos liberados por código de hóspede ou pela equipe. */
function ConveniosCard({ convenios, carregando }: { convenios: Convenio[]; carregando: boolean }) {
  const { tem } = useAuth();
  const [novo, setNovo] = useState(false);
  const [codigos, setCodigos] = useState<Convenio | null>(null);
  return (
    <Card>
      <CardTitle className="flex items-center gap-2"><Hotel className="h-4 w-4" aria-hidden /> Convênios (hóspedes)</CardTitle>
      <p className="mb-3 text-sm text-muted">Planos exclusivos aparecem só para quem tem acesso: a recepção entrega um código válido até o check-out, ou a equipe libera na ficha do cliente.</p>
      {carregando ? <p className="text-sm text-muted">Carregando…</p> : !convenios.length ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted">Nenhum convênio ainda. Crie um (ex.: Palace Hotel) e marque os planos dele como exclusivos.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {convenios.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.nome} {!c.ativo && <Badge tom="neutro">Inativo</Badge>}</p>
                <p className="text-xs text-muted">{c.planos} plano(s) · {c.acessosValidos} hóspede(s) com acesso</p>
              </div>
              {tem('clientes.convenio') && c.ativo && <Button variant="outline" onClick={() => setCodigos(c)}><Printer className="h-4 w-4" aria-hidden /> Gerar códigos</Button>}
            </li>
          ))}
        </ul>
      )}
      {tem('planos.gerenciar') && <div className="mt-3 flex justify-end"><Button variant="outline" onClick={() => setNovo(true)}><Plus className="h-4 w-4" aria-hidden /> Novo convênio</Button></div>}
      {novo && <NovoConvenioDialog onFechar={() => setNovo(false)} />}
      {codigos && <CodigosDialog convenio={codigos} onFechar={() => setCodigos(null)} />}
    </Card>
  );
}

function NovoConvenioDialog({ onFechar }: { onFechar: () => void }) {
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const criar = useAcao(() => post('/convenios', { nome: nome.trim(), descricao: descricao.trim() || undefined }), { sucesso: 'Convênio criado', onSucesso: onFechar });
  return (
    <Dialog aberto onFechar={onFechar} titulo="Novo convênio">
      <div className="grid gap-3">
        <Field label="Nome" dica="Como aparece para o cliente: “Exclusivo para hóspedes Palace Hotel”."><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Palace Hotel" /></Field>
        <Field label="Observação (opcional)"><Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Contato da recepção, regras..." /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button loading={criar.isPending} disabled={nome.trim().length < 2} onClick={() => criar.mutate(undefined)}>Criar convênio</Button></div>
    </Dialog>
  );
}

const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Abre só os cartões dos códigos numa janela própria e manda imprimir (sem o resto do painel). */
function imprimirCodigos(convenio: string, codigos: Array<{ codigo: string; validoAte: string; referencia: string | null }>) {
  const w = window.open('', '_blank', 'width=480,height=640');
  if (!w) return;
  const cartoes = codigos
    .map((g) => `<div class="c"><small>Mobloc · ${escapar(convenio)}${g.referencia ? ` · ${escapar(g.referencia)}` : ''}</small><b>${escapar(g.codigo)}</b><small>No app Mobloc: Perfil → Hóspede de hotel parceiro.<br>Válido até ${dataBr(g.validoAte)} · uso único.</small></div>`)
    .join('');
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Códigos ${escapar(convenio)}</title><style>body{font-family:Poppins,Arial,sans-serif;margin:16px;color:#2A3A59}.c{border:2px dashed #2D65A2;border-radius:12px;padding:16px;margin:0 0 12px;text-align:center;page-break-inside:avoid}b{display:block;font:700 28px/1.4 monospace;letter-spacing:.2em;margin:6px 0}small{display:block;font-size:12px;color:#3B4252}</style></head><body>${cartoes}<script>window.onload=function(){window.print()}</script></body></html>`);
  w.document.close();
}

/** Códigos de uso único para a recepção entregar ao hóspede; valem até o check-out. */
function CodigosDialog({ convenio, onFechar }: { convenio: Convenio; onFechar: () => void }) {
  const amanha = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const [checkout, setCheckout] = useState(amanha);
  const [referencia, setReferencia] = useState('');
  const [quantidade, setQuantidade] = useState('1');
  const [gerados, setGerados] = useState<Array<{ codigo: string; validoAte: string; referencia: string | null }>>([]);
  const gerar = useAcao(
    () => post<Array<{ codigo: string; validoAte: string; referencia: string | null }>>(`/convenios/${convenio.id}/codigos`, { validoAte: `${checkout}T23:59:59-03:00`, referencia: referencia.trim() || undefined, quantidade: Number(quantidade) || 1 }),
    { sucesso: 'Códigos gerados', onSucesso: (r) => setGerados(r) },
  );
  const qtdInvalida = !(Number(quantidade) >= 1 && Number(quantidade) <= 50);
  return (
    <Dialog aberto onFechar={onFechar} titulo={`Códigos de hóspede · ${convenio.nome}`}>
      {gerados.length ? (
        <>
          <div id="codigos-impressao" className="space-y-3">
            {gerados.map((g) => (
              <div key={g.codigo} className="rounded-lg border-2 border-dashed border-brand-blue p-4 text-center">
                <p className="text-xs text-muted">Mobloc · {convenio.nome}{g.referencia ? ` · ${g.referencia}` : ''}</p>
                <p className="my-1 font-mono text-2xl font-bold tracking-widest text-brand-navy">{g.codigo}</p>
                <p className="text-xs text-muted">No app Mobloc: Perfil → Hóspede de hotel parceiro. Válido até {dataBr(g.validoAte)}, uso único.</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Fechar</Button><Button onClick={() => imprimirCodigos(convenio.nome, gerados)}><Printer className="h-4 w-4" aria-hidden /> Imprimir</Button></div>
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Check-out do hóspede"><Input type="date" min={new Date().toISOString().slice(0, 10)} value={checkout} onChange={(e) => setCheckout(e.target.value)} /></Field>
            <Field label="Quantidade" erro={qtdInvalida ? 'De 1 a 50.' : undefined}><Input type="number" min={1} max={50} value={quantidade} onChange={(e) => setQuantidade(e.target.value)} /></Field>
            <Field label="Referência (opcional)" className="sm:col-span-2" dica="Ex.: quarto 204 ou nome do hóspede. Aparece só para a equipe e no papel."><Input value={referencia} onChange={(e) => setReferencia(e.target.value)} /></Field>
          </div>
          <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button loading={gerar.isPending} disabled={!checkout || qtdInvalida} onClick={() => gerar.mutate(undefined)}>Gerar códigos</Button></div>
        </>
      )}
    </Dialog>
  );
}

function PlanoDialog({ plano, convenios, onFechar }: { plano: Plano | null; convenios: Convenio[]; onFechar: () => void }) {
  const [f, setF] = useState({ nome: plano?.nome ?? '', tipo: plano?.tipo ?? 'SEMANAL', unidade: plano?.duracaoHoras ? 'horas' : 'dias', duracaoDias: String(plano?.duracaoHoras ?? plano?.duracaoDias ?? 7), valor: plano ? (plano.valorCentavos / 100).toFixed(2).replace('.', ',') : '', caucao: plano ? (plano.caucaoCentavos / 100).toFixed(2).replace('.', ',') : '', franquiaKm: plano?.franquiaKm ? String(plano.franquiaKm) : '', ativo: plano?.ativo ?? true, publico: plano?.convenioId ? `convenio:${plano.convenioId}` : plano && !plano.visivelCliente ? 'equipe' : 'todos' });
  const qtd = Number(f.duracaoDias);
  const qtdValida = Number.isInteger(qtd) && qtd >= 1 && qtd <= (f.unidade === 'horas' ? 720 : 366);
  const body = () => ({ nome: f.nome, tipo: f.tipo, duracaoDias: f.unidade === 'horas' ? Math.max(1, Math.ceil(qtd / 24)) : qtd, duracaoHoras: f.unidade === 'horas' ? qtd : null, valorCentavos: reaisParaCentavos(f.valor), caucaoCentavos: reaisParaCentavos(f.caucao || '0'), franquiaKm: f.franquiaKm ? Number(f.franquiaKm) : null, ativo: f.ativo, visivelCliente: f.publico !== 'equipe', convenioId: f.publico.startsWith('convenio:') ? f.publico.slice(9) : null });
  const acao = useAcao(() => (plano ? patch(`/planos/${plano.id}`, body()) : post('/planos', body())), { sucesso: 'Plano salvo', onSucesso: onFechar });
  const [confirmar, setConfirmar] = useState(false);
  const excluir = useAcao(() => del(`/planos/${plano?.id}`), { sucesso: 'Plano excluído', onSucesso: onFechar });
  if (plano && confirmar) {
    return (
      <Dialog aberto onFechar={onFechar} titulo={`Excluir o plano ${plano.nome}?`}>
        <p className="text-sm text-muted">O plano some da lista e do app do cliente e não pode mais ser escolhido. Locações já abertas com ele continuam iguais. Se quiser só pausar, desmarque Ativo.</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setConfirmar(false)}>Voltar</Button><Button variant="danger" loading={excluir.isPending} onClick={() => excluir.mutate(undefined)}>Excluir plano</Button></div>
      </Dialog>
    );
  }
  return (
    <Dialog aberto onFechar={onFechar} titulo={plano ? 'Editar plano' : 'Novo plano'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" className="sm:col-span-2"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value, unidade: e.target.value === 'PERSONALIZADO' ? f.unidade : 'dias', duracaoDias: String(DIAS[e.target.value]) })}>{Object.keys(DIAS).map((t) => <option key={t} value={t}>{rotulo(t)}</option>)}</Select></Field>
        <Field label="Duração" erro={qtdValida ? undefined : f.unidade === 'horas' ? 'De 1 a 720 horas.' : 'De 1 a 366 dias.'} dica={f.tipo === 'PERSONALIZADO' ? 'Plano personalizado: em dias ou em horas.' : undefined}>
          <div className="flex gap-2">
            <Input type="number" min={1} value={f.duracaoDias} onChange={(e) => setF({ ...f, duracaoDias: e.target.value })} className="min-w-0 flex-1" aria-label="Quantidade" />
            <Select value={f.unidade} disabled={f.tipo !== 'PERSONALIZADO'} onChange={(e) => setF({ ...f, unidade: e.target.value })} className="w-28" aria-label="Unidade">
              <option value="dias">dias</option>
              <option value="horas">horas</option>
            </Select>
          </div>
        </Field>
        <Field label="Valor (R$)"><Input value={f.valor} onChange={(e) => setF({ ...f, valor: mascaraMoeda(e.target.value) })} placeholder="249,00" inputMode="numeric" /></Field>
        <Field label="Caução (R$)"><Input value={f.caucao} onChange={(e) => setF({ ...f, caucao: mascaraMoeda(e.target.value) })} placeholder="0,00" inputMode="numeric" /></Field>
        <Field label="Franquia (km, vazio = livre)"><Input type="number" value={f.franquiaKm} onChange={(e) => setF({ ...f, franquiaKm: e.target.value })} /></Field>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo</label>
        <Field label="Quem pode escolher este plano" className="sm:col-span-2" dica={f.publico.startsWith('convenio:') ? 'Só aparece no app para quem usou o código da recepção ou foi liberado pela equipe.' : f.publico === 'equipe' ? 'Não aparece no app: só a equipe usa no balcão.' : undefined}>
          <Select value={f.publico} onChange={(e) => setF({ ...f, publico: e.target.value })}>
            <option value="todos">Todos os clientes (app e balcão)</option>
            {convenios.filter((c) => c.ativo || f.publico === `convenio:${c.id}`).map((c) => <option key={c.id} value={`convenio:${c.id}`}>Só hóspedes {c.nome}</option>)}
            <option value="equipe">Só a equipe, no balcão</option>
          </Select>
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {plano && <Button variant="ghost" className="text-red-600" onClick={() => setConfirmar(true)}><Trash2 className="h-4 w-4" aria-hidden /> Excluir plano</Button>}
        <div className="ml-auto flex gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button loading={acao.isPending} disabled={!f.nome || !f.valor || !qtdValida} onClick={() => acao.mutate(undefined)}>Salvar</Button></div>
      </div>
    </Dialog>
  );
}
