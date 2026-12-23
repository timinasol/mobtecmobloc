'use client';
import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CreditCard, ExternalLink, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import { Botao, Cartao, Carregando } from '@/components/cliente/ui';
import { apiCliente, enviarArquivo } from '@/lib/cliente/api';
import { useAcao, useGet } from '@/lib/cliente/hooks';
import { brl, dataHora } from '@/lib/utils';

interface PixChave { copiaECola: string; valorCentavos: number; chave: string; recebedor: string; informadoPagoEm: string | null }

async function copiar(texto: string, ok: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success(ok);
  } catch {
    toast.error('Não deu para copiar. Toque e segure o texto para copiar.');
  }
}

/**
 * PIX na chave da empresa: QR Code e copia e cola com o valor exato da fatura.
 * O banco não avisa a Mobloc; o cliente toca em "Já paguei" (com o comprovante, se quiser) e a equipe confere e dá baixa.
 */
export function PixPelaChave({ pagamentoId }: { pagamentoId: string }) {
  const pix = useGet<PixChave>(`/me/pagamentos/${pagamentoId}/pix`);
  const arquivo = useRef<HTMLInputElement>(null);
  const [comprovante, setComprovante] = useState<{ key: string; nome: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const informar = useAcao(() => apiCliente(`/me/pagamentos/${pagamentoId}/informar-pago`, { body: { comprovanteKey: comprovante?.key } }), {
    sucesso: 'Recebemos seu aviso. A equipe confere e confirma o pagamento.',
  });

  async function anexar(f: File | undefined) {
    if (!f) return;
    setEnviando(true);
    try {
      const r = await enviarArquivo<{ storageKey: string }>('/uploads', f, { pasta: 'comprovantes' }, f.name);
      setComprovante({ key: r.storageKey, nome: f.name });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  if (pix.isLoading) return <Carregando linhas={2} />;
  if (!pix.data) return <Cartao><p className="text-sm text-muted">{(pix.error as Error | null)?.message ?? 'PIX indisponível agora. Pague na loja.'}</p></Cartao>;
  const p = pix.data;
  const informado = p.informadoPagoEm;

  return (
    <Cartao className="flex flex-col items-center text-center">
      <div className="rounded-xl bg-white p-2">
        <QRCodeSVG value={p.copiaECola} size={220} level="M" role="img" aria-label={`QR Code do PIX de ${brl(p.valorCentavos)}`} />
      </div>
      <p className="mt-2 text-sm text-muted">
        {brl(p.valorCentavos)} para <strong className="text-brand-navy">{p.recebedor}</strong>
      </p>
      <Botao variante="secundario" className="mt-3" onClick={() => void copiar(p.copiaECola, 'Código copiado. Cole no app do seu banco.')}>
        Copiar código PIX
      </Botao>
      <p className="mt-2 w-full break-all rounded-lg bg-bg p-2 text-left font-mono text-xs text-muted">{p.copiaECola}</p>
      <p className="mt-2 text-sm text-muted">
        Ou pague na chave <button type="button" className="font-semibold text-brand-blue underline underline-offset-2" onClick={() => void copiar(p.chave, 'Chave PIX copiada.')}>{p.chave}</button> com o valor exato.
      </p>

      <div className="mt-4 w-full border-t border-border pt-4 text-left">
        {informado ? (
          <p className="text-sm text-brand-navy">
            Você avisou o pagamento em {dataHora(informado)}. A equipe confere no banco e confirma: a fatura aparece como paga aqui.
          </p>
        ) : (
          <>
            <p className="text-sm font-semibold text-brand-navy">Já pagou?</p>
            <p className="text-sm text-muted">Anexe o comprovante (opcional) e avise. A equipe confere no banco e confirma.</p>
            <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" className="sr-only" onChange={(e) => void anexar(e.target.files?.[0])} aria-label="Comprovante do PIX" />
            <Botao variante="contorno" className="mt-2" carregando={enviando} onClick={() => arquivo.current?.click()}>
              <Paperclip className="h-4 w-4" aria-hidden /> {comprovante ? `Comprovante: ${comprovante.nome}` : 'Anexar comprovante'}
            </Botao>
            <Botao className="mt-2" carregando={informar.isPending} disabled={enviando} onClick={() => informar.mutate(undefined)}>
              Já paguei
            </Botao>
          </>
        )}
      </div>
    </Cartao>
  );
}

/**
 * Cartão de crédito ou débito pelo Link de Pagamento Cielo: o cliente paga na tela segura da Cielo
 * (débito com autenticação do banco) e a baixa sai sozinha quando a Cielo aprova.
 */
export function CartaoCielo({ pagamentoId, valorCentavos, meios, parcelasMax, onPago }: { pagamentoId: string; valorCentavos: number; meios: string[]; parcelasMax: number; onPago: () => void }) {
  const [aguardando, setAguardando] = useState(false);
  const gerar = useAcao(() => apiCliente<{ url: string }>(`/me/pagamentos/${pagamentoId}/cartao`, { method: 'POST' }), {
    onSucesso: (r) => {
      setAguardando(true);
      // Nova aba: o app continua aberto conferindo o pagamento.
      const janela = window.open(r.url, '_blank', 'noopener');
      if (!janela) window.location.href = r.url;
    },
  });

  // Enquanto o cliente paga na Cielo, confere a cada 5 s (a consulta dá baixa se aprovado).
  useEffect(() => {
    if (!aguardando) return;
    const t = setInterval(async () => {
      try {
        const r = await apiCliente<{ situacao: string }>(`/me/pagamentos/${pagamentoId}/cartao`);
        if (r.situacao === 'PAGO') {
          setAguardando(false);
          toast.success('Pagamento aprovado. Obrigado!');
          onPago();
        } else if (r.situacao === 'NEGADO') {
          toast.error('O cartão foi recusado. Tente outro cartão ou pague por PIX.');
        }
      } catch {
        /* segue tentando */
      }
    }, 5000);
    return () => clearInterval(t);
  }, [aguardando, pagamentoId, onPago]);

  const tipos = meios.includes('CreditCard') && meios.includes('DebitCard') ? 'crédito ou débito' : meios.includes('DebitCard') ? 'débito' : 'crédito';
  return (
    <Cartao>
      <p className="flex items-center gap-2 font-semibold text-brand-navy">
        <CreditCard className="h-5 w-5 text-brand-blue" aria-hidden /> Cartão de {tipos}
      </p>
      <p className="mt-1 text-sm text-muted">
        Você paga na página segura da Cielo{meios.includes('CreditCard') && parcelasMax > 1 ? `, em até ${parcelasMax}x no crédito` : ''}. Os dados do cartão não passam pela Mobloc.
      </p>
      {aguardando ? (
        <div role="status" className="mt-3 rounded-xl bg-blue-50 p-3 text-sm text-brand-navy">
          Conferindo o pagamento com a Cielo… Quando aprovar, esta fatura aparece como paga.
        </div>
      ) : null}
      <Botao className="mt-3" carregando={gerar.isPending} onClick={() => gerar.mutate(undefined)}>
        <ExternalLink className="h-4 w-4" aria-hidden /> {aguardando ? 'Abrir a página da Cielo de novo' : `Pagar ${brl(valorCentavos)} no cartão`}
      </Botao>
    </Cartao>
  );
}
