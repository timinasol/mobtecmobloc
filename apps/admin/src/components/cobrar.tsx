'use client';
import { useState } from 'react';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import type { PagamentoResponse } from '@mobloc/shared';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { brl, dataHora } from '@/lib/utils';

/** Gera um PIX no gateway (Pagar.me) para enviar ao cliente pagar de onde estiver. */
export function CobrarDialog({ pagamentoId, onFechar }: { pagamentoId: string | null; onFechar: () => void }) {
  const [resultado, setResultado] = useState<PagamentoResponse | null>(null);
  const cfg = useGet<{ pagamentoOnline: boolean }>(pagamentoId ? '/pagamentos/config-publica' : null);
  const acao = useAcao(() => post<PagamentoResponse>(`/pagamentos/${pagamentoId}/cobrar`, { metodo: 'PIX' }), { sucesso: 'PIX gerado', onSucesso: setResultado });
  const fechar = () => { setResultado(null); onFechar(); };
  const copiar = (t: string) => { void navigator.clipboard.writeText(t); toast.success('PIX copiado. Cole no WhatsApp do cliente.'); };
  return (
    <Dialog aberto={!!pagamentoId} onFechar={fechar} titulo="Enviar PIX ao cliente">
      {cfg.data?.pagamentoOnline === false ? (
        <>
          <p className="text-sm">O pagamento online ainda não está ativo, então não dá para gerar PIX de verdade.</p>
          <p className="mt-2 text-sm text-muted">Use <strong>Receber</strong> na fatura para registrar o que o cliente pagou no balcão. Para cobrar online, configure a Pagar.me em Configurações → Integrações.</p>
          <div className="mt-4 flex justify-end"><Button variant="outline" onClick={fechar}>Fechar</Button></div>
        </>
      ) : !resultado ? (
        <>
          <p className="text-sm">Gera um PIX copia e cola desta fatura. Quando o cliente pagar, a baixa é automática.</p>
          <p className="mt-2 text-xs text-muted">Cartão online o cliente paga pelo app (os dados do cartão nunca passam pelo painel). No balcão, use <strong>Receber</strong>.</p>
          <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={fechar}>Cancelar</Button><Button loading={acao.isPending} disabled={cfg.isLoading} onClick={() => acao.mutate(undefined)}>Gerar PIX</Button></div>
        </>
      ) : (
        <div className="space-y-3 text-sm">
          <p>Valor: <strong>{brl(resultado.valorCentavos)}</strong> · vale até {dataHora(resultado.cobrancaExpiraEm)}</p>
          {resultado.pixQrCode && (
            <div>
              <p className="mb-1 font-medium">PIX copia e cola</p>
              <div className="flex gap-2"><code className="flex-1 truncate rounded bg-bg p-2 text-xs">{resultado.pixQrCode}</code><Button size="icon" variant="outline" aria-label="Copiar PIX" onClick={() => copiar(resultado.pixQrCode!)}><Copy className="h-4 w-4" /></Button></div>
            </div>
          )}
          <p className="text-xs text-muted">A confirmação chega sozinha pelo gateway.</p>
          <div className="flex justify-end"><Button variant="outline" onClick={fechar}>Fechar</Button></div>
        </div>
      )}
    </Dialog>
  );
}
