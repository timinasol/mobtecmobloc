'use client';
import { useState } from 'react';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import type { PagamentoResponse } from '@mobloc/shared';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Field, Select } from './ui/primitives';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { brl, dataHora } from '@/lib/utils';

/** Gera cobrança PIX/boleto no gateway (Pagar.me) e mostra QR/linha digitável para enviar ao cliente. */
export function CobrarDialog({ pagamentoId, onFechar }: { pagamentoId: string | null; onFechar: () => void }) {
  const [metodo, setMetodo] = useState<'PIX' | 'BOLETO'>('PIX');
  const [resultado, setResultado] = useState<PagamentoResponse | null>(null);
  const cfg = useGet<{ pagamentoOnline: boolean }>(pagamentoId ? '/pagamentos/config-publica' : null);
  const acao = useAcao(() => post<PagamentoResponse>(`/pagamentos/${pagamentoId}/cobrar`, { metodo }), { sucesso: 'Cobrança gerada', onSucesso: setResultado });
  const fechar = () => { setResultado(null); onFechar(); };
  const copiar = (t: string) => { void navigator.clipboard.writeText(t); toast.success('Copiado'); };
  return (
    <Dialog aberto={!!pagamentoId} onFechar={fechar} titulo="Gerar cobrança">
      {cfg.data?.pagamentoOnline === false ? (
        <>
          <p className="text-sm">O pagamento online ainda não está ativo, então não dá para gerar PIX ou boleto de verdade.</p>
          <p className="mt-2 text-sm text-muted">Receba no balcão e registre em Financeiro → <strong>Baixa</strong> na fatura. Para cobrar online, configure a Pagar.me em Configurações → Integrações.</p>
          <div className="mt-4 flex justify-end"><Button variant="outline" onClick={fechar}>Fechar</Button></div>
        </>
      ) : !resultado ? (
        <>
          <Field label="Método"><Select value={metodo} onChange={(e) => setMetodo(e.target.value as 'PIX' | 'BOLETO')}><option value="PIX">PIX</option><option value="BOLETO">Boleto</option></Select></Field>
          <p className="mt-2 text-xs text-muted">Cartão é cobrado pelo app do cliente (tokenização com a chave pública, os dados do cartão nunca passam pelo painel).</p>
          <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={fechar}>Cancelar</Button><Button loading={acao.isPending} disabled={cfg.isLoading} onClick={() => acao.mutate(undefined)}>Gerar</Button></div>
        </>
      ) : (
        <div className="space-y-3 text-sm">
          <p>Valor: <strong>{brl(resultado.valorCentavos)}</strong> · expira {dataHora(resultado.cobrancaExpiraEm)}</p>
          {resultado.pixQrCode && (
            <div>
              <p className="mb-1 font-medium">PIX copia e cola</p>
              <div className="flex gap-2"><code className="flex-1 truncate rounded bg-bg p-2 text-xs">{resultado.pixQrCode}</code><Button size="icon" variant="outline" onClick={() => copiar(resultado.pixQrCode!)}><Copy className="h-4 w-4" /></Button></div>
            </div>
          )}
          {resultado.boletoLinhaDigitavel && (
            <div>
              <p className="mb-1 font-medium">Linha digitável</p>
              <div className="flex gap-2"><code className="flex-1 truncate rounded bg-bg p-2 text-xs">{resultado.boletoLinhaDigitavel}</code><Button size="icon" variant="outline" onClick={() => copiar(resultado.boletoLinhaDigitavel!)}><Copy className="h-4 w-4" /></Button></div>
              {resultado.boletoUrl && <a className="mt-2 inline-block text-brand-blue" href={resultado.boletoUrl} target="_blank" rel="noreferrer">Abrir boleto</a>}
            </div>
          )}
          <p className="text-xs text-muted">A confirmação chega automaticamente pelo webhook do gateway.</p>
        </div>
      )}
    </Dialog>
  );
}
