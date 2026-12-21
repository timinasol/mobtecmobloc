'use client';
import { useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, CircleAlert, KeyRound, Plug, ShieldCheck, Trash2 } from 'lucide-react';
import { CATEGORIAS_INTEGRACAO, validarValoresIntegracao, type IntegracaoVisao, type ProvedorId } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Card, Field, Input, Select } from '@/components/ui/primitives';
import { del, post, put, useAcao, useGet } from '@/hooks/use-api';
import { cn, dataHora } from '@/lib/utils';
import { WhatsappConexao } from './whatsapp-conexao';
import { API_URL } from '@/lib/api';

/** Endereço que a equipe cadastra no provedor para receber as notificações. */
const WEBHOOKS: Record<string, { rotulo: string; caminho: string } | undefined> = {
  cielo: { rotulo: 'URL de notificação (mande para a Cielo no pedido do Merchant ID)', caminho: 'cielo' },
  clicksign: { rotulo: 'URL do webhook (cadastre na Clicksign em Configurações → Webhooks)', caminho: 'assinaturas' },
};

interface Campo { chave: string; rotulo: string; tipo: string; obrigatorio?: boolean; dica?: string; padrao?: string; opcoes?: Array<{ valor: string; rotulo: string }> }
interface Provedor { id: ProvedorId; nome: string; categoria: string; descricao: string; funcional: boolean; testavel: boolean; oculto?: boolean; campos: Campo[] }
interface Resposta { catalogo: Provedor[]; integracoes: IntegracaoVisao[] }

function status(p: Provedor, i?: IntegracaoVisao) {
  if (i?.origem === 'painel') return { rotulo: p.funcional ? 'Ativa' : 'Credenciais salvas', tom: 'verde' as const };
  if (i?.atualizadoEm) return { rotulo: 'Desativada', tom: 'neutro' as const };
  if (i?.origem === 'env') return { rotulo: 'Usando o servidor (.env)', tom: 'azul' as const };
  return { rotulo: 'Não configurada', tom: 'neutro' as const };
}

/** Configurações → Integrações. Só o ADMIN vê (e a API só aceita o ADMIN). */
export function Integracoes() {
  const { data } = useGet<Resposta>('/admin/integracoes');
  const [aberto, setAberto] = useState<Provedor | null>(null);
  if (!data) return null;
  const visao = (id: string) => data.integracoes.find((i) => i.provedor === id);

  return (
    <div className="space-y-8">
      <Card className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-blue" aria-hidden />
        <p className="text-sm text-muted">
          Chaves e senhas ficam <strong className="text-brand-navy">cifradas no banco</strong> e nunca voltam para a tela. Integrações marcadas como
          <strong className="text-brand-navy"> funcionando</strong> passam a valer na hora para a empresa, no lugar da configuração do servidor.
          As demais guardam as credenciais enquanto a sincronização é construída.
        </p>
      </Card>

      {CATEGORIAS_INTEGRACAO.map((cat) => {
        // Provedor substituído (ex.: Pagar.me → maquininha Cielo) só aparece se já tiver algo salvo ou no .env.
        const itens = data.catalogo.filter((p) => p.categoria === cat && (!p.oculto || (visao(p.id)?.origem ?? 'nenhuma') !== 'nenhuma' || !!visao(p.id)?.atualizadoEm));
        if (!itens.length) return null;
        return (
          <section key={cat} aria-labelledby={`cat-${cat}`}>
            <h2 id={`cat-${cat}`} className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">{cat}</h2>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {itens.map((p) => {
                const i = visao(p.id);
                const st = status(p, i);
                return (
                  <Card key={p.id} className="flex flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-blue/10 text-brand-blue"><Plug className="h-5 w-5" aria-hidden /></span>
                        <div>
                          <h3 className="font-semibold">{p.nome}</h3>
                          <p className="text-xs text-muted">{p.funcional ? 'Funcionando no sistema' : 'Só credenciais, por enquanto'}</p>
                        </div>
                      </div>
                      <Badge tom={st.tom} className="shrink-0 whitespace-nowrap">{st.rotulo}</Badge>
                    </div>
                    <p className="mt-3 flex-1 text-sm text-muted">{p.descricao}</p>
                    {i?.ultimoTeste && (
                      <p className={cn('mt-3 flex items-center gap-1.5 text-xs', i.ultimoTeste.ok ? 'text-success' : 'text-danger')}>
                        {i.ultimoTeste.ok ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <CircleAlert className="h-3.5 w-3.5" aria-hidden />}
                        {i.ultimoTeste.mensagem} · {dataHora(i.ultimoTeste.em)}
                      </p>
                    )}
                    <Button className="mt-4 self-start" variant={i?.atualizadoEm ? 'outline' : 'default'} onClick={() => setAberto(p)}>
                      <KeyRound className="h-4 w-4" aria-hidden /> {i?.atualizadoEm ? 'Editar' : 'Configurar'}
                    </Button>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}

      <Dialog aberto={!!aberto} onFechar={() => setAberto(null)} titulo={aberto ? `Integração · ${aberto.nome}` : ''} largura="max-w-xl">
        {aberto && <FormIntegracao provedor={aberto} visao={visao(aberto.id)} onFechar={() => setAberto(null)} />}
      </Dialog>
    </div>
  );
}

function FormIntegracao({ provedor: p, visao, onFechar }: { provedor: Provedor; visao?: IntegracaoVisao; onFechar: () => void }) {
  const salvo = !!visao?.atualizadoEm;
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(p.campos.map((c) => [c.chave, c.tipo === 'segredo' ? '' : (visao?.valores[c.chave] || c.padrao || '')])),
  );
  const [ativo, setAtivo] = useState(salvo ? !!visao?.ativo : true);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [teste, setTeste] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // Para validar no navegador, segredo em branco já salvo conta como preenchido.
  const efetivos = () => Object.fromEntries(p.campos.map((c) => [c.chave, c.tipo === 'segredo' && !valores[c.chave] && visao?.segredos[c.chave]?.preenchido ? '••••' : valores[c.chave]]));
  const validarCampo = (chave: string) => validarValoresIntegracao(p.id, efetivos())[chave];

  const corpo = () => ({ ativo, valores: Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, v])) });
  const salvar = useAcao(() => put(`/admin/integracoes/${p.id}`, corpo()), { sucesso: `${p.nome} salva`, invalidar: [['/admin/integracoes'], ['/admin/configuracoes']], onSucesso: onFechar });
  const testar = useAcao(() => post<{ ok: boolean; mensagem: string }>(`/admin/integracoes/${p.id}/testar`, { valores }), { invalidar: [['/admin/integracoes']], onSucesso: setTeste });
  const remover = useAcao(() => del(`/admin/integracoes/${p.id}`), { sucesso: `${p.nome} removida`, invalidar: [['/admin/integracoes'], ['/admin/configuracoes']], onSucesso: onFechar });

  const focarPrimeiroErro = (e: Record<string, string>) => {
    const primeiro = p.campos.find((c) => e[c.chave]);
    if (primeiro) requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(`[name="${primeiro.chave}"]`)?.focus());
  };

  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    if (ativo) {
      const e = validarValoresIntegracao(p.id, efetivos());
      setErros(e);
      if (Object.keys(e).length) return focarPrimeiroErro(e);
    }
    salvar.mutate(undefined);
  };

  const pedirTeste = () => {
    const e = validarValoresIntegracao(p.id, efetivos());
    setErros(e);
    if (Object.keys(e).length) return focarPrimeiroErro(e);
    setTeste(null);
    testar.mutate(undefined);
  };

  if (confirmarRemocao) {
    return (
      <div>
        <p className="text-sm">
          Remover a integração com <strong>{p.nome}</strong>? As credenciais salvas serão apagadas{p.funcional ? ' e a empresa volta a usar a configuração do servidor, se houver' : ''}.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmarRemocao(false)}>Voltar</Button>
          <Button variant="danger" loading={remover.isPending} onClick={() => remover.mutate(undefined)}>Remover integração</Button>
        </div>
      </div>
    );
  }

  const conexaoWhatsapp = p.id === 'whatsapp' && salvo && !!visao?.ativo && visao.valores.provedor === 'evolution';
  return (
    <div className="space-y-5">
      {conexaoWhatsapp && <WhatsappConexao />}
      <form ref={form} noValidate onSubmit={enviar} className="space-y-5">
      <p className="text-sm text-muted">{p.descricao}</p>
      {!p.funcional && (
        <p className="rounded-lg bg-brand-yellow/15 px-3 py-2 text-sm text-brand-navy">
          Por enquanto o sistema só guarda e testa estas credenciais. A troca de dados com {p.nome} vem numa próxima etapa.
        </p>
      )}
      {visao?.origem === 'env' && !salvo && (
        <p className="rounded-lg bg-brand-blue/10 px-3 py-2 text-sm text-brand-navy">Hoje esta integração funciona pela configuração do servidor. Salvando aqui, a da empresa passa a valer no lugar.</p>
      )}

      {WEBHOOKS[p.id] && (
        <div className="rounded-lg border border-border bg-bg px-3 py-2 text-sm">
          <p className="font-medium">{WEBHOOKS[p.id]!.rotulo}</p>
          <code className="mt-1 block break-all text-brand-navy">{new URL(`/api/v1/webhooks/${WEBHOOKS[p.id]!.caminho}`, API_URL).toString()}</code>
        </div>
      )}

      <div className="grid gap-4">
        {p.campos.map((c) => {
          const segredoSalvo = c.tipo === 'segredo' ? visao?.segredos[c.chave] : undefined;
          const props = {
            name: c.chave,
            value: valores[c.chave] ?? '',
            'aria-invalid': erros[c.chave] ? true : undefined,
            className: cn(erros[c.chave] && 'border-danger'),
            onChange: (e: { target: { value: string } }) => {
              setValores((v) => ({ ...v, [c.chave]: e.target.value }));
              if (erros[c.chave]) setErros((x) => ({ ...x, [c.chave]: '' }));
            },
            onBlur: () => setErros((x) => ({ ...x, [c.chave]: (valores[c.chave] || segredoSalvo?.preenchido) || c.obrigatorio ? (validarCampo(c.chave) ?? '') : '' })),
          };
          const dica = segredoSalvo?.preenchido
            ? `Salvo${segredoSalvo.final ? ` (termina em ${segredoSalvo.final})` : ''}. Deixe em branco para manter.`
            : c.dica;
          return (
            <Field key={c.chave} label={c.rotulo} obrigatorio={c.obrigatorio} dica={dica} erro={erros[c.chave] || undefined}>
              {c.tipo === 'selecao' ? (
                <Select {...props}>
                  {!c.padrao && <option value="">Escolha…</option>}
                  {c.opcoes?.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </Select>
              ) : (
                <Input
                  {...props}
                  type={c.tipo === 'segredo' ? 'password' : c.tipo === 'url' ? 'url' : 'text'}
                  inputMode={c.tipo === 'numero' ? 'numeric' : undefined}
                  autoComplete={c.tipo === 'segredo' ? 'new-password' : 'off'}
                  spellCheck={false}
                  placeholder={segredoSalvo?.preenchido ? '••••••••' : undefined}
                />
              )}
            </Field>
          );
        })}
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3">
        <input type="checkbox" className="h-4 w-4 accent-brand-blue" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
        <span className="text-sm">
          <strong>Ativar</strong> {p.funcional ? '— passa a valer para a empresa ao salvar' : '— marcar como em uso'}
        </span>
      </label>

      {teste && (
        <p role="status" className={cn('flex items-start gap-2 rounded-lg px-3 py-2 text-sm', teste.ok ? 'bg-green-50 text-success' : 'bg-red-50 text-danger')}>
          {teste.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
          {teste.mensagem}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <div>
          {salvo && (
            <Button type="button" variant="ghost" className="text-danger" onClick={() => setConfirmarRemocao(true)}>
              <Trash2 className="h-4 w-4" aria-hidden /> Remover
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {p.testavel && (
            <Button type="button" variant="outline" loading={testar.isPending} onClick={pedirTeste}>Testar conexão</Button>
          )}
          <Button type="submit" loading={salvar.isPending}>Salvar</Button>
        </div>
      </div>
      </form>
    </div>
  );
}
