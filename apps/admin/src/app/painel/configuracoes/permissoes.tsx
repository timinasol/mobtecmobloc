'use client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { put, useAcao, useGet } from '@/hooks/use-api';
import { cn } from '@/lib/utils';

interface Matriz {
  catalogo: Array<{ chave: string; grupo: string; rotulo: string }>;
  perfis: Array<{ perfil: string; permissoes: string[]; padrao: string[]; personalizado: boolean }>;
}

const NOME_PERFIL: Record<string, string> = { FINANCEIRO: 'Financeiro', OPERACAO: 'Operação', ATENDIMENTO: 'Atendimento', VISTORIADOR: 'Vistoriador' };
const igual = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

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
  const alternar = (perfil: string, chave: string, marcado: boolean) => {
    const lista = atual(perfil);
    setRascunho({ ...rascunho, [perfil]: marcado ? [...lista, chave] : lista.filter((c) => c !== chave) });
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted">
          Marque o que cada perfil pode fazer. O <strong className="text-brand-navy">Admin</strong> sempre tem acesso total e é o único que edita esta tela.
          Tirar uma permissão esconde o menu ou o botão e a API também passa a recusar.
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
              <th scope="col" className="px-4 py-3 text-left font-semibold">Permissão</th>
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
                <tr className="bg-bg">
                  <th scope="rowgroup" colSpan={data.perfis.length + 1} className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted">{g}</th>
                </tr>
                {data.catalogo.filter((c) => c.grupo === g).map((c) => (
                  <tr key={c.chave} className="border-t border-border">
                    <th scope="row" className="px-4 py-1 text-left font-normal">{c.rotulo}</th>
                    {data.perfis.map((p) => {
                      const marcado = atual(p.perfil).includes(c.chave);
                      const mudou = marcado !== p.permissoes.includes(c.chave);
                      return (
                        <td key={p.perfil} className={cn('text-center', mudou && 'bg-brand-yellow/15')}>
                          <label className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md hover:bg-bg">
                            <input
                              type="checkbox"
                              className="h-4 w-4 cursor-pointer accent-brand-blue"
                              checked={marcado}
                              onChange={(e) => alternar(p.perfil, c.chave, e.target.checked)}
                              aria-label={`${NOME_PERFIL[p.perfil]}: ${c.rotulo}`}
                            />
                          </label>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
