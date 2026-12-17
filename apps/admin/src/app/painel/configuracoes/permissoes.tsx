'use client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { put, useAcao, useGet } from '@/hooks/use-api';
import { cn } from '@/lib/utils';

interface Matriz {
  catalogo: Array<{ chave: string; grupo: string; tipo: 'tela' | 'acao'; rotulo: string }>;
  perfis: Array<{ perfil: string; permissoes: string[]; padrao: string[]; personalizado: boolean }>;
}

const NOME_PERFIL: Record<string, string> = { FINANCEIRO: 'Financeiro', OPERACAO: 'Operação', ATENDIMENTO: 'Atendimento', VISTORIADOR: 'Vistoriador' };
const igual = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** Em Configurações cada ação já mostra a tela (usuários, auditoria...), então não depende de "ver parâmetros". */
const TELAS_INDEPENDENTES = new Set(['Configurações']);

/** Matriz perfil × permissão. Só o ADMIN vê esta aba (e a API só aceita o ADMIN). */
export function Permissoes() {
  const { data } = useGet<Matriz>('/admin/permissoes');
  const [rascunho, setRascunho] = useState<Record<string, string[] | null>>({});
  useEffect(() => setRascunho({}), [data]);

  const atual = (perfil: string) => {
    const p = data?.perfis.find((x) => x.perfil === perfil);
    if (!p) return [];
    const r = rascunho[perfil];
    return r === undefined ? p.permissoes : r === null ? p.padrao : r;
  };
  const alterados = useMemo(
    () => Object.keys(rascunho).filter((perfil) => {
      const p = data?.perfis.find((x) => x.perfil === perfil);
      if (!p) return false;
      return rascunho[perfil] === null ? p.personalizado : !igual(rascunho[perfil] as string[], p.permissoes);
    }),
    [rascunho, data],
  );

  const salvar = useAcao(
    () => put('/admin/permissoes', { perfis: Object.fromEntries(alterados.map((p) => [p, rascunho[p]])) }),
    { sucesso: 'Permissões salvas. Valem para a equipe em até 30 segundos.', invalidar: [['/admin/permissoes'], ['permissoes-minhas']] },
  );

  if (!data) return null;
  const grupos = [...new Set(data.catalogo.map((c) => c.grupo))];
  // Tela e ações andam juntas: marcar uma ação marca a tela; desmarcar a tela desmarca as ações dela.
  const telaDe = (grupo: string) => (TELAS_INDEPENDENTES.has(grupo) ? undefined : data.catalogo.find((c) => c.grupo === grupo && c.tipo === 'tela'));
  const alternar = (perfil: string, item: Matriz['catalogo'][number], marcado: boolean) => {
    let lista = atual(perfil).filter((c) => c !== item.chave);
    const tela = telaDe(item.grupo);
    if (marcado) {
      lista.push(item.chave);
      if (tela && item.tipo === 'acao' && !lista.includes(tela.chave)) lista.push(tela.chave);
    } else if (tela && item.tipo === 'tela') {
      const acoes = new Set(data.catalogo.filter((c) => c.grupo === item.grupo).map((c) => c.chave));
      lista = lista.filter((c) => !acoes.has(c));
    }
    setRascunho({ ...rascunho, [perfil]: lista });
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted">
          Em cada tela, a primeira linha libera <strong className="text-brand-navy">abrir a tela</strong> (aparece no menu) e as de baixo liberam
          os botões dentro dela. Tirar uma permissão esconde o menu ou o botão e a API também passa a recusar.
          O <strong className="text-brand-navy">Admin</strong> sempre tem acesso total e é o único que edita esta tela.
        </p>
        <div className="flex items-center gap-3">
          {alterados.length > 0 && <span className="text-sm text-muted">{alterados.length === 1 ? '1 perfil alterado' : `${alterados.length} perfis alterados`}</span>}
          {alterados.length > 0 && <Button variant="outline" onClick={() => setRascunho({})}>Descartar</Button>}
          <Button loading={salvar.isPending} onClick={() => (alterados.length ? salvar.mutate(undefined) : undefined)}>Salvar permissões</Button>
        </div>
      </Card>

      <div className="max-h-[calc(100vh-18rem)] min-h-[320px] overflow-auto rounded-xl border border-border bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_theme(colors.border)]">
            <tr>
              <th scope="col" className="px-4 py-3 text-left font-semibold">Tela e ações</th>
              {data.perfis.map((p) => {
                const restaurado = rascunho[p.perfil] === null;
                const personalizado = restaurado ? false : rascunho[p.perfil] !== undefined ? !igual(atual(p.perfil), p.padrao) : p.personalizado;
                return (
                  <th key={p.perfil} scope="col" className="w-36 px-2 py-3 text-center align-top font-semibold">
                    <div>{NOME_PERFIL[p.perfil] ?? p.perfil}</div>
                    <div className="mt-1 flex min-h-6 items-center justify-center gap-1">
                      {personalizado ? (
                        <>
                          <Badge tom="azul">personalizado</Badge>
                          <button
                            type="button"
                            title="Voltar ao padrão do sistema"
                            aria-label={`Voltar ${NOME_PERFIL[p.perfil]} ao padrão`}
                            onClick={() => setRascunho({ ...rascunho, [p.perfil]: null })}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-bg hover:text-brand-navy"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </>
                      ) : <span className="text-xs font-normal text-muted">padrão</span>}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g}>
                {data.catalogo.filter((c) => c.grupo === g).map((c, idx) => {
                  const ehTela = c.tipo === 'tela';
                  const tela = telaDe(g);
                  return (
                    <tr key={c.chave} className={cn('border-t border-border', ehTela && 'bg-bg', idx === 0 && 'border-t-2')}>
                      <th scope="row" className={cn('px-4 py-1 text-left', ehTela ? 'font-semibold' : 'pl-9 font-normal')}>
                        {ehTela ? <><span className="block text-brand-navy">{g}</span><span className="block text-xs font-normal text-muted">{c.rotulo}</span></> : c.rotulo}
                      </th>
                      {data.perfis.map((p) => {
                        const lista = atual(p.perfil);
                        const marcado = lista.includes(c.chave);
                        const mudou = marcado !== p.permissoes.includes(c.chave);
                        const semTela = !ehTela && !!tela && !lista.includes(tela.chave);
                        return (
                          <td key={p.perfil} className={cn('text-center', mudou && 'bg-brand-yellow/15')}>
                            <label className={cn('inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md hover:bg-bg', semTela && 'opacity-40')} title={semTela ? 'Marcar esta ação libera também a tela' : undefined}>
                              <input
                                type="checkbox"
                                className="h-4 w-4 cursor-pointer accent-brand-blue"
                                checked={marcado}
                                onChange={(e) => alternar(p.perfil, c, e.target.checked)}
                                aria-label={`${NOME_PERFIL[p.perfil]}: ${g} — ${c.rotulo}`}
                              />
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
