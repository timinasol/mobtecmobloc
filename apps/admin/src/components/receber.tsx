'use client';
import { useEffect, useMemo, useState } from 'react';
import { Banknote, CreditCard, Plus, QrCode, Trash2 } from 'lucide-react';
import { BANDEIRAS_CARTAO, descreverParte, mascaraMoeda, MAX_PARCELAS, type FormaBalcao, type ParteRecebimento } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { post, useAcao } from '@/hooks/use-api';
import { brl, cn, reaisParaCentavos } from '@/lib/utils';

/** O que a tela precisa saber da cobrança para receber no balcão. */
export interface CobrancaReceber {
  id: string;
  valorCentavos: number;
  descricao?: string | null;
  cliente?: string | null;
}

interface ParteForm {
  metodo: FormaBalcao;
  valor: string;
  tipoCartao: 'CREDITO' | 'DEBITO';
  parcelas: string;
  bandeira: string;
  autorizacao: string;
  entregue: string;
}

const FORMAS: Array<{ id: FormaBalcao; nome: string; icone: typeof Banknote }> = [
  { id: 'DINHEIRO', nome: 'Dinheiro', icone: Banknote },
  { id: 'PIX', nome: 'PIX', icone: QrCode },
  { id: 'CARTAO', nome: 'Cartão', icone: CreditCard },
];

const centavosParaTexto = (c: number) => (c > 0 ? mascaraMoeda(String(c)) : '');
const valorDe = (t: string) => (t ? reaisParaCentavos(t) : 0);
const novaParte = (valorCentavos: number, metodo: FormaBalcao = 'DINHEIRO'): ParteForm => ({
  metodo, valor: centavosParaTexto(valorCentavos), tipoCartao: 'CREDITO', parcelas: '1', bandeira: '', autorizacao: '', entregue: '',
});

function paraApi(p: ParteForm): ParteRecebimento {
  const valorCentavos = valorDe(p.valor);
  if (p.metodo === 'CARTAO') {
    return {
      metodo: 'CARTAO', valorCentavos, tipoCartao: p.tipoCartao, parcelas: p.tipoCartao === 'DEBITO' ? 1 : Number(p.parcelas),
      ...(p.bandeira ? { bandeira: p.bandeira } : {}), ...(p.autorizacao.trim() ? { autorizacao: p.autorizacao.trim() } : {}),
    };
  }
  if (p.metodo === 'DINHEIRO' && valorDe(p.entregue) > 0) return { metodo: 'DINHEIRO', valorCentavos, valorRecebidoCentavos: valorDe(p.entregue) };
  return { metodo: p.metodo, valorCentavos };
}

/**
 * Receber no balcão: uma ou várias formas (dinheiro com troco, PIX, cartão na maquininha com
 * crédito/débito e parcelas). Antes de gravar, mostra o resumo para conferir e confirmar.
 */
export function ReceberDialog({ cobranca, onFechar }: { cobranca: CobrancaReceber | null; onFechar: () => void }) {
  const devido = cobranca?.valorCentavos ?? 0;
  const [partes, setPartes] = useState<ParteForm[]>([]);
  const [observacao, setObservacao] = useState('');
  const [conferindo, setConferindo] = useState(false);

  useEffect(() => {
    if (!cobranca) return;
    setPartes([novaParte(cobranca.valorCentavos)]);
    setObservacao('');
    setConferindo(false);
  }, [cobranca]);

  const conta = useMemo(() => {
    const total = partes.reduce((s, p) => s + valorDe(p.valor), 0);
    const troco = partes.reduce((s, p) => s + (p.metodo === 'DINHEIRO' && valorDe(p.entregue) > valorDe(p.valor) ? valorDe(p.entregue) - valorDe(p.valor) : 0), 0);
    const faltaEntregue = partes.some((p) => p.metodo === 'DINHEIRO' && valorDe(p.entregue) > 0 && valorDe(p.entregue) < valorDe(p.valor));
    const parteVazia = partes.some((p) => valorDe(p.valor) <= 0);
    return { total, troco, diferenca: total - devido, faltaEntregue, parteVazia };
  }, [partes, devido]);

  const precisaObservacao = conta.diferenca !== 0;
  const podeConferir = !conta.parteVazia && !conta.faltaEntregue && (!precisaObservacao || observacao.trim().length >= 3);

  const receber = useAcao(
    () => post(`/pagamentos/${cobranca!.id}/baixa-manual`, { partes: partes.map(paraApi), ...(observacao.trim() ? { observacao: observacao.trim() } : {}) }),
    { sucesso: 'Pagamento recebido. Se a moto estava bloqueada por atraso, ela é liberada sozinha.', onSucesso: onFechar },
  );

  const mudar = (i: number, m: Partial<ParteForm>) => setPartes(partes.map((p, j) => (j === i ? { ...p, ...m } : p)));
  const adicionar = () => {
    const resto = Math.max(devido - conta.total, 0);
    setPartes([...partes, novaParte(resto, partes.some((p) => p.metodo === 'CARTAO') ? 'PIX' : 'CARTAO')]);
  };

  return (
    <Dialog aberto={!!cobranca} onFechar={onFechar} titulo={conferindo ? 'Confira antes de confirmar' : `Receber ${brl(devido)}`} largura="max-w-2xl">
      {cobranca && (cobranca.cliente || cobranca.descricao) && (
        <p className="-mt-2 mb-4 text-sm text-muted">{[cobranca.cliente, cobranca.descricao].filter(Boolean).join(' · ')}</p>
      )}

      {!conferindo ? (
        <>
          <div className="grid gap-3">
            {partes.map((p, i) => (
              <fieldset key={i} className="rounded-lg border border-border p-3">
                <legend className="sr-only">Forma {i + 1}</legend>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex gap-1" role="radiogroup" aria-label="Forma de pagamento">
                    {FORMAS.map((f) => (
                      <button key={f.id} type="button" role="radio" aria-checked={p.metodo === f.id} onClick={() => mudar(i, { metodo: f.id })}
                        className={cn('flex h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors duration-150',
                          p.metodo === f.id ? 'border-brand-blue bg-brand-blue text-white' : 'border-border bg-white hover:bg-bg')}>
                        <f.icone className="h-4 w-4" aria-hidden /> {f.nome}
                      </button>
                    ))}
                  </div>
                  <Field label="Valor" className="w-36">
                    <Input inputMode="numeric" placeholder="0,00" value={p.valor} onChange={(e) => mudar(i, { valor: mascaraMoeda(e.target.value) })} />
                  </Field>
                  {partes.length > 1 && (
                    <Button variant="ghost" size="icon" aria-label={`Remover forma ${i + 1}`} onClick={() => setPartes(partes.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                  )}
                </div>

                {p.metodo === 'CARTAO' && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-4">
                    <div className="flex flex-col gap-1 text-sm">
                      <span className="font-medium">Tipo</span>
                      <div className="flex gap-1" role="radiogroup" aria-label="Crédito ou débito">
                        {(['CREDITO', 'DEBITO'] as const).map((t) => (
                          <button key={t} type="button" role="radio" aria-checked={p.tipoCartao === t} onClick={() => mudar(i, { tipoCartao: t, ...(t === 'DEBITO' ? { parcelas: '1' } : {}) })}
                            className={cn('h-10 flex-1 rounded-lg border text-sm font-medium', p.tipoCartao === t ? 'border-brand-blue bg-brand-blue/10 text-brand-blue' : 'border-border bg-white')}>
                            {t === 'CREDITO' ? 'Crédito' : 'Débito'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <Field label="Parcelas">
                      <Select value={p.parcelas} disabled={p.tipoCartao === 'DEBITO'} onChange={(e) => mudar(i, { parcelas: e.target.value })}>
                        {Array.from({ length: MAX_PARCELAS }, (_, k) => k + 1).map((n) => (
                          <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x de ${brl(Math.round(valorDe(p.valor) / n))}`}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Bandeira">
                      <Select value={p.bandeira} onChange={(e) => mudar(i, { bandeira: e.target.value })}>
                        <option value="">Não informar</option>
                        {BANDEIRAS_CARTAO.map((b) => <option key={b}>{b}</option>)}
                      </Select>
                    </Field>
                    <Field label="Autorização / NSU" dica="Do comprovante da maquininha">
                      <Input value={p.autorizacao} maxLength={40} onChange={(e) => mudar(i, { autorizacao: e.target.value })} />
                    </Field>
                  </div>
                )}

                {p.metodo === 'DINHEIRO' && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Cliente entregou (opcional)" erro={valorDe(p.entregue) > 0 && valorDe(p.entregue) < valorDe(p.valor) ? 'Menor que o valor em dinheiro' : undefined}>
                      <Input inputMode="numeric" placeholder="0,00" value={p.entregue} onChange={(e) => mudar(i, { entregue: mascaraMoeda(e.target.value) })} />
                    </Field>
                    {valorDe(p.entregue) > valorDe(p.valor) && (
                      <div className="flex items-end pb-2 text-sm">Troco: <strong className="ml-1 text-base">{brl(valorDe(p.entregue) - valorDe(p.valor))}</strong></div>
                    )}
                  </div>
                )}
              </fieldset>
            ))}
          </div>

          {partes.length < 5 && (
            <Button variant="outline" className="mt-3" onClick={adicionar}><Plus className="h-4 w-4" /> Dividir em outra forma</Button>
          )}

          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg bg-bg p-4 text-sm sm:grid-cols-4">
            <div><dt className="text-muted">Devido</dt><dd className="font-semibold">{brl(devido)}</dd></div>
            <div><dt className="text-muted">Somando</dt><dd className="font-semibold">{brl(conta.total)}</dd></div>
            <div>
              <dt className="text-muted">{conta.diferenca < 0 ? 'Falta' : conta.diferenca > 0 ? 'Passou' : 'Diferença'}</dt>
              <dd className={cn('font-semibold', conta.diferenca !== 0 && 'text-danger')}>{brl(Math.abs(conta.diferenca))}</dd>
            </div>
            <div><dt className="text-muted">Troco</dt><dd className="font-semibold">{brl(conta.troco)}</dd></div>
          </dl>

          <Field className="mt-4" label={precisaObservacao ? 'Motivo da diferença (obrigatório)' : 'Observação (opcional)'}
            dica={precisaObservacao ? 'Ex.: desconto autorizado pelo gerente. Fica no registro do pagamento.' : 'Fica no registro do pagamento.'}>
            <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} />
          </Field>

          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={onFechar}>Cancelar</Button>
            <Button disabled={!podeConferir} onClick={() => setConferindo(true)}>Conferir recebimento</Button>
          </div>
        </>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {partes.map((p, i) => {
              const a = paraApi(p);
              return (
                <li key={i} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <span>{descreverParte(a)}{a.autorizacao ? <span className="text-muted"> · NSU {a.autorizacao}</span> : null}</span>
                  <strong>{brl(a.valorCentavos)}</strong>
                </li>
              );
            })}
          </ul>
          <dl className="mt-4 grid gap-1 text-sm">
            <div className="flex justify-between"><dt>Total recebido</dt><dd className="text-base font-semibold">{brl(conta.total)}</dd></div>
            {conta.troco > 0 && <div className="flex justify-between text-brand-navy"><dt>Devolver de troco</dt><dd className="text-base font-semibold">{brl(conta.troco)}</dd></div>}
            {conta.diferenca !== 0 && <div className="flex justify-between text-danger"><dt>{conta.diferenca < 0 ? 'Desconto' : 'A mais'}</dt><dd className="font-semibold">{brl(Math.abs(conta.diferenca))}</dd></div>}
            {observacao.trim() && <div className="text-muted">Observação: {observacao.trim()}</div>}
          </dl>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConferindo(false)}>Voltar e corrigir</Button>
            <Button loading={receber.isPending} onClick={() => receber.mutate(undefined)}>Confirmar recebimento</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
