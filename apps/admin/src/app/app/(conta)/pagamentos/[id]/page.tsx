'use client';
import { useParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { apenasDigitos, mascaraCartao, mascaraValidadeCartao } from '@mobloc/shared';
import { StatusCliente } from '@/components/cliente/status';
import { Botao, BotaoLink, Campo, Cartao, Carregando, Tela, Vazio } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useAcao, useGet, useTempoReal } from '@/lib/cliente/hooks';
import { tokenizarCartao } from '@/lib/cliente/pagarme';
import type { Fatura } from '@/lib/cliente/tipos';
import { rotulo } from '@/lib/rotulos';
import { brl, cn, data, dataHora } from '@/lib/utils';

type Forma = 'PIX' | 'CARTAO' | 'LOJA';

const FORMAS: Array<{ id: Forma; titulo: string; texto: string }> = [
  { id: 'PIX', titulo: 'PIX', texto: 'Na hora, confirmação automática' },
  { id: 'CARTAO', titulo: 'Cartão de crédito', texto: 'À vista ou parcelado' },
  { id: 'LOJA', titulo: 'Pagar na loja', texto: 'Dinheiro, PIX ou cartão (crédito ou débito) no balcão' },
];

function PagarNaLoja() {
  return (
    <Cartao>
      <p className="font-semibold text-brand-navy">Pague no balcão da Mobloc</p>
      <p className="mt-1 text-sm text-muted">
        Aceitamos dinheiro, PIX e cartão de crédito ou débito (dá para parcelar no crédito e até dividir entre formas). Assim que a equipe registrar, esta fatura aparece como paga aqui.
      </p>
      <BotaoLink href="/app/suporte" variante="contorno" className="mt-3">
        Falar com a central
      </BotaoLink>
    </Cartao>
  );
}

const opcao = (ativo: boolean) =>
  cn('flex min-h-14 cursor-pointer flex-col justify-center rounded-xl border-2 bg-white px-4 py-3 focus-within:ring-2 focus-within:ring-brand-blue focus-within:ring-offset-2', ativo ? 'border-brand-blue bg-blue-50' : 'border-border');

export default function Pagamento() {
  const { id } = useParams<{ id: string }>();
  const lista = useGet<Fatura[]>('/me/pagamentos');
  const cfg = useGet<{ provider: string; publicKey: string | null; pagamentoOnline?: boolean }>('/pagamentos/config-publica');
  const cartoes = useGet<Array<{ id: string; bandeira: string | null; ultimos4: string | null }>>('/me/cartoes');
  const [forma, setForma] = useState<Forma>('PIX');
  const [cartao, setCartao] = useState({ numero: '', nome: '', validade: '', cvv: '', salvar: true });
  const [cartaoId, setCartaoId] = useState<string | null>(null);
  const [parcelas, setParcelas] = useState(1);
  const f = lista.data?.find((x) => x.id === id);
  const { refetch } = lista;

  // Confirmação do PIX chega em tempo real (webhook do gateway → API → Socket.IO).
  useTempoReal<{ pagamentoId: string }>(
    'pagamento:confirmado',
    useCallback(
      (e) => {
        if (e.pagamentoId === id) {
          void refetch();
          toast.success('Pagamento confirmado. Obrigado!');
        }
      },
      [id, refetch],
    ),
  );

  const cobrar = useAcao(
    async () => {
      const url = `/pagamentos/${id}/cobrar`;
      if (forma === 'PIX') return apiCliente<Fatura>(url, { body: { metodo: 'PIX' } });
      if (cartaoId) return apiCliente<Fatura>(url, { body: { metodo: 'CARTAO', cartaoId, parcelas } });
      if (!cfg.data?.publicKey && cfg.data?.provider !== 'mock') throw new Error('Pagamento com cartão indisponível agora. Use o PIX ou pague na loja.');
      const cardToken = cfg.data?.provider === 'mock' ? `tok_mock_${apenasDigitos(cartao.numero).slice(-4)}` : await tokenizarCartao(cfg.data!.publicKey!, cartao);
      return apiCliente<Fatura>(url, { body: { metodo: 'CARTAO', cardToken, salvarCartao: cartao.salvar, parcelas } });
    },
    { onSucesso: (r) => r.status === 'PAGO' && toast.success('Pagamento aprovado. Obrigado!') },
  );

  async function copiarPix(codigo: string) {
    try {
      await navigator.clipboard.writeText(codigo);
      toast.success('Código copiado. Cole no app do seu banco.');
    } catch {
      toast.error('Não deu para copiar. Toque e segure o código abaixo para copiar.');
    }
  }

  if (lista.isLoading || cfg.isLoading) {
    return (
      <Tela voltar="/app/pagamentos">
        <Carregando />
      </Tela>
    );
  }
  if (!f) {
    return (
      <Tela voltar="/app/pagamentos" titulo="Fatura não encontrada">
        <Vazio titulo="Esta fatura não está mais na sua conta" texto="Veja a lista de pagamentos." />
      </Tela>
    );
  }

  const pago = f.status === 'PAGO';
  // Sem gateway real a empresa recebe no balcão; o webapp não gera cobrança simulada.
  const online = cfg.data?.pagamentoOnline !== false;
  const pixPronto = forma === 'PIX' && !!f.pixQrCode && f.metodo === 'PIX';
  const cartaoPronto = !!cartaoId || (apenasDigitos(cartao.numero).length >= 13 && cartao.nome.trim().length >= 3 && cartao.validade.length === 5 && cartao.cvv.length >= 3);
  const maxParcelas = f.valorCentavos >= 10000 ? 12 : f.valorCentavos >= 5000 ? 3 : 1;

  return (
    <Tela voltar="/app/pagamentos" titulo={brl(f.valorCentavos)} sub={f.descricao ?? rotulo(f.tipo)}>
      <Cartao>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">Vencimento {data(f.vencimento)}</p>
          <StatusCliente valor={f.status} />
        </div>
        {pago && <p className="mt-2 font-semibold text-success">Pago em {dataHora(f.pagoEm)}</p>}
      </Cartao>

      {!pago && !online && <PagarNaLoja />}

      {!pago && online && (
        <>
          <fieldset className="mb-3">
            <legend className="mb-2 text-sm font-semibold text-brand-navy">Como você quer pagar?</legend>
            <div className="space-y-2">
              {FORMAS.map((m) => (
                <label key={m.id} className={opcao(forma === m.id)}>
                  <input type="radio" name="forma" className="sr-only" checked={forma === m.id} onChange={() => setForma(m.id)} />
                  <span className={cn('font-semibold', forma === m.id ? 'text-brand-blue' : 'text-brand-navy')}>{m.titulo}</span>
                  <span className="text-sm text-muted">{m.texto}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {forma === 'LOJA' && <PagarNaLoja />}

          {forma === 'PIX' && pixPronto && (
            <Cartao className="flex flex-col items-center text-center">
              <div className="rounded-xl bg-white p-2">
                <QRCodeSVG value={f.pixQrCode!} size={220} level="M" role="img" aria-label="QR Code do PIX" />
              </div>
              <p className="mt-2 text-sm text-muted">Válido até {dataHora(f.cobrancaExpiraEm)}</p>
              <Botao variante="secundario" className="mt-3" onClick={() => void copiarPix(f.pixQrCode!)}>
                Copiar código PIX
              </Botao>
              <p className="mt-2 w-full break-all rounded-lg bg-bg p-2 text-left font-mono text-xs text-muted">{f.pixQrCode}</p>
              <p className="mt-2 text-sm text-muted">Pagou? A confirmação aparece aqui sozinha em poucos segundos.</p>
            </Cartao>
          )}

          {forma === 'CARTAO' && (
            <Cartao>
              {!!cartoes.data?.length && (
                <fieldset className="mb-3">
                  <legend className="mb-1 text-sm font-semibold text-brand-navy">Cartões salvos</legend>
                  {cartoes.data.map((c) => (
                    <label key={c.id} className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-border last:border-0">
                      <input type="checkbox" checked={cartaoId === c.id} onChange={() => setCartaoId(cartaoId === c.id ? null : c.id)} className="h-5 w-5 accent-brand-blue" />
                      <span className="font-medium text-brand-navy">
                        {c.bandeira?.toUpperCase()} •••• {c.ultimos4}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
              {!cartaoId && (
                <>
                  <Campo rotulo="Número do cartão" value={cartao.numero} onChange={(e) => setCartao({ ...cartao, numero: mascaraCartao(e.target.value) })} inputMode="numeric" autoComplete="cc-number" />
                  <Campo rotulo="Nome impresso" value={cartao.nome} onChange={(e) => setCartao({ ...cartao, nome: e.target.value.toUpperCase() })} autoComplete="cc-name" />
                  <div className="grid grid-cols-2 gap-3">
                    <Campo rotulo="Validade" placeholder="MM/AA" value={cartao.validade} onChange={(e) => setCartao({ ...cartao, validade: mascaraValidadeCartao(e.target.value) })} inputMode="numeric" autoComplete="cc-exp" />
                    <Campo rotulo="CVV" type="password" value={cartao.cvv} onChange={(e) => setCartao({ ...cartao, cvv: apenasDigitos(e.target.value, 4) })} inputMode="numeric" autoComplete="cc-csc" />
                  </div>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-brand-navy">
                    <input type="checkbox" checked={cartao.salvar} onChange={(e) => setCartao({ ...cartao, salvar: e.target.checked })} className="h-5 w-5 accent-brand-blue" />
                    Salvar cartão para as próximas renovações
                  </label>
                </>
              )}
              {maxParcelas > 1 && (
                <fieldset className="mt-2">
                  <legend className="mb-1 text-sm font-semibold text-brand-navy">Parcelas</legend>
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: maxParcelas }, (_, k) => k + 1).map((n) => (
                      <label
                        key={n}
                        className={cn(
                          'inline-flex min-h-11 min-w-16 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-brand-blue',
                          parcelas === n ? 'border-brand-blue bg-brand-blue text-white' : 'border-border bg-white text-brand-navy',
                        )}
                      >
                        <input type="radio" name="parcelas" className="sr-only" checked={parcelas === n} onChange={() => setParcelas(n)} />
                        {n === 1 ? 'À vista' : `${n}x`}
                      </label>
                    ))}
                  </div>
                  {parcelas > 1 && (
                    <p className="mt-1 text-sm text-muted">
                      {parcelas}x de {brl(Math.round(f.valorCentavos / parcelas))}
                    </p>
                  )}
                </fieldset>
              )}
              <p className="mt-3 text-xs text-muted">Os dados do cartão vão direto para a Pagar.me; a Mobloc não guarda o número.</p>
            </Cartao>
          )}

          {forma === 'PIX' && !pixPronto && (
            <Botao carregando={cobrar.isPending} onClick={() => cobrar.mutate(undefined)}>
              Gerar PIX
            </Botao>
          )}
          {forma === 'CARTAO' && (
            <Botao disabled={!cartaoPronto} carregando={cobrar.isPending} onClick={() => cobrar.mutate(undefined)}>
              {parcelas > 1 ? `Pagar ${parcelas}x de ${brl(Math.round(f.valorCentavos / parcelas))}` : `Pagar ${brl(f.valorCentavos)}`}
            </Botao>
          )}
        </>
      )}
    </Tela>
  );
}
