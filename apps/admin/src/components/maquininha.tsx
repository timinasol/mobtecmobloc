'use client';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Smartphone, XCircle } from 'lucide-react';
import { rotuloFormaMaquininha, type FormaMaquininha } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/primitives';
import { del, post, useAcao, useGet } from '@/hooks/use-api';
import { brl } from '@/lib/utils';

export interface ConfigMaquininha {
  ativa: boolean;
  sandbox: boolean;
  terminais: Array<{ nome: string; numero: string }>;
}

export interface CobrancaMaquininhaApi {
  id: string;
  pagamentoId: string;
  status: 'AGUARDANDO' | 'PAGA' | 'CANCELADA' | 'EXPIRADA' | 'ERRO';
  valorCentavos: number;
  forma: FormaMaquininha | null;
  parcelas: number;
  formaPaga: FormaMaquininha | null;
  parcelasPagas: number | null;
  valorPagoCentavos: number | null;
  bandeira: string | null;
  cartaoFinal: string | null;
  autorizacao: string | null;
  nsu: string | null;
  terminal: string | null;
  erro: string | null;
  baixadaEm: string | null;
  pagamentoStatus?: string;
}

const FINAL: Record<'CANCELADA' | 'EXPIRADA' | 'ERRO', string> = {
  CANCELADA: 'Pedido tirado da maquininha.',
  EXPIRADA: 'Ninguém pagou em 1 hora e o pedido saiu da maquininha.',
  ERRO: 'A Cielo não aceitou o pedido.',
};

/**
 * Manda uma parte do recebimento (cartão ou PIX) para a maquininha Cielo Smart e acompanha até o cliente pagar.
 * Paga → `onPaga` preenche a parte com o que a Cielo devolveu (tipo, parcelas, bandeira, NSU).
 */
export function CobrarNaMaquininha({
  pagamentoId, config, forma, parcelas, valorCentavos, cobrancaId, pagaAntes, onEnviada, onPaga, onSolta,
}: {
  pagamentoId: string;
  config: ConfigMaquininha;
  forma: FormaMaquininha;
  parcelas: number;
  valorCentavos: number;
  cobrancaId: string | null;
  /** A parte já foi preenchida com o pagamento da maquininha (não consulta de novo). */
  pagaAntes: boolean;
  onEnviada: (id: string) => void;
  onPaga: (c: CobrancaMaquininhaApi) => void;
  onSolta: () => void;
}) {
  const [terminal, setTerminal] = useState(config.terminais.length === 1 ? config.terminais[0]!.numero : '');
  const [clienteEscolhe, setClienteEscolhe] = useState(false);
  const [ultima, setUltima] = useState<CobrancaMaquininhaApi | null>(null);
  const avisada = useRef<string | null>(null);

  const consulta = useGet<CobrancaMaquininhaApi>(cobrancaId && !pagaAntes ? `/maquininha/cobrancas/${cobrancaId}` : null, undefined, {
    refetchInterval: cobrancaId && ultima?.status !== 'PAGA' ? 3000 : undefined,
  });
  const c = consulta.data && consulta.data.id === cobrancaId ? consulta.data : null;

  // Callbacks em ref: o pai recria as funções a cada render e o efeito só deve reagir à resposta da API.
  const avisos = useRef({ onPaga, onSolta });
  avisos.current = { onPaga, onSolta };
  useEffect(() => {
    if (!c) return;
    setUltima(c);
    if (avisada.current === `${c.id}:${c.status}`) return;
    if (c.status === 'PAGA') {
      avisada.current = `${c.id}:${c.status}`;
      avisos.current.onPaga(c);
    } else if (c.status !== 'AGUARDANDO') {
      avisada.current = `${c.id}:${c.status}`;
      avisos.current.onSolta();
    }
  }, [c]);

  const enviar = useAcao(
    () => post<CobrancaMaquininhaApi>('/maquininha/cobrancas', {
      pagamentoId, valorCentavos, ...(clienteEscolhe ? {} : { forma, parcelas: forma === 'CREDITO' ? parcelas : 1 }), ...(terminal ? { terminal } : {}),
    }),
    { invalidar: [['nada']], onSucesso: (r) => { setUltima(r); onEnviada(r.id); } },
  );
  const cancelar = useAcao(() => del<CobrancaMaquininhaApi>(`/maquininha/cobrancas/${cobrancaId}`), {
    sucesso: 'Pedido tirado da maquininha.',
    invalidar: [['nada']],
    onSucesso: (r) => { setUltima(r); onSolta(); },
  });
  const simular = useAcao(() => post<CobrancaMaquininhaApi>(`/maquininha/cobrancas/${cobrancaId}/simular`), {
    invalidar: [[`/maquininha/cobrancas/${cobrancaId}`]],
  });

  if (cobrancaId && (c?.status ?? 'AGUARDANDO') === 'AGUARDANDO') {
    const nomeTerminal = config.terminais.find((t) => t.numero === (c?.terminal ?? terminal))?.nome;
    return (
      <div className="mt-3 rounded-lg border border-brand-blue/40 bg-brand-blue/5 p-3 text-sm" role="status" aria-live="polite">
        <p className="flex items-center gap-2 font-semibold text-brand-navy">
          <Smartphone className="h-4 w-4" aria-hidden /> Esperando o cliente pagar {brl(valorCentavos)} na maquininha{nomeTerminal ? ` (${nomeTerminal})` : ''}
        </p>
        <ol className="mt-2 list-decimal pl-5 text-muted">
          <li>Na maquininha, abra <strong>Pedidos</strong> e toque no pedido de {brl(valorCentavos)}.</li>
          <li>Toque em <strong>Pagar valor total</strong> e passe o cartão ou mostre o QR do PIX.</li>
          <li>Esta tela confirma sozinha quando a Cielo aprovar.</li>
        </ol>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" loading={cancelar.isPending} onClick={() => cancelar.mutate(undefined)}>
            <XCircle className="h-4 w-4" aria-hidden /> Tirar da maquininha
          </Button>
          {config.sandbox && (
            <Button variant="outline" loading={simular.isPending} onClick={() => simular.mutate(undefined)}>Simular pagamento (teste)</Button>
          )}
        </div>
      </div>
    );
  }

  if (pagaAntes && !(ultima?.status === 'PAGA' && ultima.id === cobrancaId)) {
    return (
      <p className="mt-3 flex items-center gap-2 rounded-lg bg-success/10 p-3 text-sm font-medium text-success" role="status">
        <CheckCircle2 className="h-4 w-4" aria-hidden /> Pago na maquininha. Os dados vieram da Cielo.
      </p>
    );
  }

  if (ultima?.status === 'PAGA' && ultima.id === cobrancaId) {
    return (
      <p className="mt-3 flex items-center gap-2 rounded-lg bg-success/10 p-3 text-sm font-medium text-success" role="status">
        <CheckCircle2 className="h-4 w-4" aria-hidden />
        Pago na maquininha: {rotuloFormaMaquininha(ultima.formaPaga ?? ultima.forma, ultima.parcelasPagas ?? ultima.parcelas)}
        {ultima.bandeira ? ` · ${ultima.bandeira}` : ''}{ultima.cartaoFinal ? ` final ${ultima.cartaoFinal}` : ''}
      </p>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-dashed border-border p-3">
      {ultima && ultima.status !== 'AGUARDANDO' && ultima.status !== 'PAGA' && (
        <p className="mb-2 text-sm text-danger">{FINAL[ultima.status]}{ultima.erro ? ` ${ultima.erro}` : ''}</p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        {config.terminais.length > 1 && (
          <Field label="Maquininha" className="min-w-44">
            <Select value={terminal} onChange={(e) => setTerminal(e.target.value)}>
              <option value="">Qualquer uma da loja</option>
              {config.terminais.map((t) => <option key={t.numero} value={t.numero}>{t.nome}</option>)}
            </Select>
          </Field>
        )}
        <label className="flex h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4" checked={clienteEscolhe} onChange={(e) => setClienteEscolhe(e.target.checked)} />
          Cliente escolhe a forma na maquininha
        </label>
        <Button className="w-full sm:w-auto" loading={enviar.isPending} disabled={valorCentavos <= 0} onClick={() => enviar.mutate(undefined)}>
          <Smartphone className="h-4 w-4" aria-hidden /> Cobrar na maquininha
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">
        {brl(valorCentavos)} · {clienteEscolhe ? 'O cliente escolhe crédito, débito ou PIX na hora.' : `Vai como ${rotuloFormaMaquininha(forma, forma === 'CREDITO' ? parcelas : 1)}.`}
        {config.sandbox ? ' Integração em modo teste (sandbox): nenhuma maquininha real recebe o pedido.' : ''}
      </p>
    </div>
  );
}
