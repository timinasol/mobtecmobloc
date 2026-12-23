'use client';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Trash2, TriangleAlert, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ResultadoExclusaoLote } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/primitives';
import type { SelecaoTabela } from '@/components/ui/table';
import { post } from '@/hooks/use-api';
import { ApiError } from '@/lib/api';

/** Seleção de linhas que sobrevive à troca de página e guarda o nome de cada uma para a confirmação. */
export function useSelecaoLote<T>(linhas: T[] | undefined, chave: (l: T) => string, rotulo: (l: T) => string) {
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set());
  const nomes = useRef(new Map<string, string>());
  for (const l of linhas ?? []) nomes.current.set(chave(l), rotulo(l));
  const selecao: SelecaoTabela = { marcados, alterar: setMarcados, rotulo: (id) => nomes.current.get(id) ?? 'registro' };
  return { selecao, marcados, nome: (id: string) => nomes.current.get(id) ?? 'Registro', definir: setMarcados };
}

interface Props {
  /** caminho da API: /locacoes, /reservas, /clientes, /vistorias */
  caminho: string;
  marcados: Set<string>;
  definir: (s: Set<string>) => void;
  nome: (id: string) => string;
  /** ["locação", "locações", "a"]: singular, plural e a terminação do gênero ("a" ou "o"). */
  entidade: [string, string, 'a' | 'o'];
  /** O que acontece e o que é recusado, em uma ou duas frases. */
  regra: string;
  /** chaves de consulta para recarregar a lista */
  invalidar: string[];
}

/** Barra fixa com "N selecionados · Excluir" e a confirmação (com motivo) que mostra o resultado de cada item. */
export function ExcluirSelecionados({ caminho, marcados, definir, nome, entidade, regra, invalidar }: Props) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erroMotivo, setErroMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ excluidos: number; recusados: Array<{ id: string; nome: string; mensagem: string }> } | null>(null);
  const n = marcados.size;
  const rotulo = (q: number) => `${q} ${q === 1 ? entidade[0] : entidade[1]}`;
  /** "excluíd" → excluída, excluídas, excluído, excluídos */
  const conc = (raiz: string, q: number) => `${raiz}${entidade[2]}${q === 1 ? '' : 's'}`;
  const ids = [...marcados];

  const fechar = () => {
    setAberto(false);
    setResultado(null);
    setMotivo('');
    setErroMotivo('');
  };

  async function excluir() {
    if (motivo.trim().length < 3) {
      setErroMotivo('Escreva o motivo (pelo menos 3 letras). Fica na auditoria.');
      return;
    }
    setEnviando(true);
    try {
      const r = await post<ResultadoExclusaoLote>(`${caminho}/excluir-lote`, { ids, motivo: motivo.trim() });
      await Promise.all(invalidar.map((k) => qc.invalidateQueries({ queryKey: [k] })));
      // Ficam marcados só os que não saíram, para a pessoa resolver e tentar de novo.
      definir(new Set(r.recusados.map((x) => x.id)));
      if (!r.recusados.length) {
        toast.success(`${rotulo(r.excluidos.length)} ${conc('excluíd', r.excluidos.length)}.`);
        fechar();
        return;
      }
      setResultado({ excluidos: r.excluidos.length, recusados: r.recusados.map((x) => ({ id: x.id, nome: nome(x.id), mensagem: x.mensagem })) });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Não deu para excluir agora. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  if (!n && !aberto) return null;
  return (
    <>
      {n > 0 && <div aria-hidden className="h-20" />}
      {n > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(42,58,89,0.08)] backdrop-blur lg:left-60">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-brand-navy" aria-live="polite">{`${rotulo(n)} ${conc('selecionad', n)}`}</p>
            <div className="flex gap-2">
              <Button variant="ghost" className="min-h-11" onClick={() => definir(new Set())}><X className="h-4 w-4" aria-hidden /> Limpar</Button>
              <Button variant="danger" className="min-h-11" onClick={() => setAberto(true)}><Trash2 className="h-4 w-4" aria-hidden /> Excluir {rotulo(n)}</Button>
            </div>
          </div>
        </div>
      )}

      <Dialog aberto={aberto} onFechar={fechar} titulo={resultado ? 'Resultado da exclusão' : `Excluir ${rotulo(n)}?`}>
        {resultado ? (
          <div className="grid gap-3">
            {resultado.excluidos > 0 && (
              <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden /> {rotulo(resultado.excluidos)} {conc('excluíd', resultado.excluidos)}.</p>
            )}
            <p className="flex items-center gap-2 text-sm font-medium text-brand-navy"><TriangleAlert className="h-5 w-5 shrink-0 text-brand-yellow" aria-hidden /> {resultado.recusados.length === 1 ? `1 ${entidade[0]} ficou` : `${rotulo(resultado.recusados.length)} ficaram`}, pelo motivo abaixo:</p>
            <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {resultado.recusados.map((r) => (
                <li key={r.id} className="p-3 text-sm">
                  <p className="font-medium">{r.nome}</p>
                  <p className="text-muted">{r.mensagem}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted">{resultado.recusados.length === 1 ? `${entidade[2] === 'a' ? 'Ela' : 'Ele'} continua ${conc('selecionad', 1)}` : `Continuam ${conc('selecionad', 2)}`}: resolva o motivo e tente de novo.</p>
            <div className="flex justify-end"><Button className="min-h-11" onClick={fechar}>Entendi</Button></div>
          </div>
        ) : (
          <div className="grid gap-4">
            <p className="text-sm text-muted">{regra}</p>
            <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
              {ids.slice(0, 50).map((id) => <li key={id} className="px-3 py-2">{nome(id)}</li>)}
              {ids.length > 50 && <li className="px-3 py-2 text-muted">e mais {ids.length - 50}</li>}
            </ul>
            <Field label="Motivo" erro={erroMotivo || undefined} dica="Fica registrado na auditoria de cada item.">
              <Textarea value={motivo} onChange={(e) => { setMotivo(e.target.value); setErroMotivo(''); }} onBlur={() => motivo && motivo.trim().length < 3 && setErroMotivo('Escreva o motivo (pelo menos 3 letras).')} rows={2} placeholder="Ex.: lançadas por engano no teste" />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" className="min-h-11" onClick={fechar}>Voltar</Button>
              <Button variant="danger" className="min-h-11" loading={enviando} onClick={() => void excluir()}>Excluir {rotulo(n)}</Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
