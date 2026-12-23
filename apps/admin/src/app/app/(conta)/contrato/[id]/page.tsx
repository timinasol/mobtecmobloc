'use client';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { AssinaturaPad, type AssinaturaPadRef } from '@/components/cliente/assinatura-pad';
import { ClicksignEmbutido } from '@/components/cliente/clicksign-embutido';
import { Botao, Cartao, Carregando, Tela, Vazio } from '@/components/cliente/ui';
import { apiCliente } from '@/lib/cliente/api';
import { useAcao, useGet } from '@/lib/cliente/hooks';
import { comprimirImagem, localizacaoAtual } from '@/lib/cliente/navegador';
import { TextoContrato } from '@/components/contrato/texto-contrato';

interface Contrato { id: string; tipo: string; status: string; conteudoRenderizado: string; provedorAssinatura?: string; statusExterno?: string | null }

function paraDataUri(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Não deu para ler a foto.'));
    r.readAsDataURL(b);
  });
}

/** Assinatura eletrônica: leitura obrigatória até o fim → aceite → desenho da assinatura (+ selfie opcional). */
export default function ContratoTela() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [assinouNaClicksign, setAssinouNaClicksign] = useState(false);
  // Depois de assinar no quadro da Clicksign, confere até o webhook marcar o contrato como assinado.
  const { data: contratos, isLoading } = useGet<Contrato[]>('/me/contratos', undefined, assinouNaClicksign ? { refetchInterval: 3000 } : {});
  const c = contratos?.find((x) => x.id === id);
  const embutida = useGet<{ signatarioId: string; endpoint: string } | null>(c?.provedorAssinatura === 'CLICKSIGN' && c.status === 'PENDENTE' ? `/me/contratos/${id}/assinatura-embutida` : null);
  const [leu, setLeu] = useState(false);
  const [aceite, setAceite] = useState(false);
  const [etapa, setEtapa] = useState<'leitura' | 'assinatura'>('leitura');
  const [selfie, setSelfie] = useState<string | null>(null);
  const [padVazio, setPadVazio] = useState(true);
  const pad = useRef<AssinaturaPadRef>(null);
  const fimTexto = useRef<HTMLDivElement>(null);
  const nomeDoc = c?.tipo === 'CONTRATO' ? 'contrato' : 'aditivo';

  // Chegou ao fim do texto (o marcador no final ficou visível) = leitura completa.
  useEffect(() => {
    const alvo = fimTexto.current;
    if (!alvo || etapa !== 'leitura') return;
    const obs = new IntersectionObserver(([e]) => e?.isIntersecting && setLeu(true), { threshold: 0.1 });
    obs.observe(alvo);
    return () => obs.disconnect();
  }, [c, etapa]);

  const assinar = useAcao(
    async (assinaturaBase64: string) => {
      const coords = await localizacaoAtual(10_000);
      return apiCliente(`/me/contratos/${id}/assinar`, {
        body: { leituraCompleta: true, aceite: true, assinaturaBase64, ...(selfie ? { selfieBase64: selfie } : {}), ...(coords ?? {}), dispositivo: navigator.userAgent.slice(0, 250) },
      });
    },
    { sucesso: 'Contrato assinado! Agora é só retirar sua moto no ponto.', onSucesso: () => router.replace('/app') },
  );
  const reenviar = useAcao(() => apiCliente(`/me/contratos/${id}/reenviar`, { body: {} }), { sucesso: 'Reenviamos o link para o seu e-mail e WhatsApp.' });

  async function abrirPdf() {
    // Abre a aba antes da resposta: navegador de celular bloqueia janela aberta depois de um await.
    const aba = window.open('', '_blank');
    try {
      const r = await apiCliente<{ url: string }>(`/me/contratos/${id}/pdf`);
      if (aba) aba.location.href = r.url;
      else window.location.href = r.url;
    } catch {
      aba?.close();
      toast.error('Não deu para abrir o PDF agora. Tente de novo em instantes.');
    }
  }

  async function lerSelfie(arquivo: File | undefined) {
    if (!arquivo) return;
    try {
      setSelfie(await paraDataUri(await comprimirImagem(arquivo, 800, 0.7)));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const aoMudarPad = useCallback((v: boolean) => setPadVazio(v), []);

  if (isLoading) {
    return (
      <Tela voltar="/app">
        <Carregando />
      </Tela>
    );
  }
  if (!c) {
    return (
      <Tela voltar="/app" titulo="Contrato">
        <Vazio titulo="Contrato não encontrado" texto="Ele pode ter sido cancelado. Fale com a central se precisar." />
      </Tela>
    );
  }

  if (c.status === 'ASSINADO') {
    return (
      <Tela voltar="/app" titulo="Contrato assinado">
        <Cartao className="text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" aria-hidden />
          <p className="mt-2 text-sm text-muted">Uma cópia fica sempre disponível aqui.</p>
          <Botao className="mt-3" onClick={() => void abrirPdf()}>
            Baixar PDF assinado
          </Botao>
        </Cartao>
      </Tela>
    );
  }

  if (c.provedorAssinatura === 'CLICKSIGN' && embutida.isLoading) {
    return (
      <Tela voltar="/app">
        <Carregando />
      </Tela>
    );
  }

  if (c.provedorAssinatura === 'CLICKSIGN' && embutida.data) {
    return (
      <Tela voltar="/app" titulo={`Assine o ${nomeDoc}`} sub="Leia até o fim e confirme aqui mesmo. A assinatura é eletrônica, pela Clicksign." className="max-w-2xl">
        {assinouNaClicksign ? (
          <Cartao className="text-center" role="status">
            <CheckCircle2 className="mx-auto h-12 w-12 text-success" aria-hidden />
            <p className="mt-2 font-semibold text-brand-navy">Assinatura enviada!</p>
            <p className="mt-1 text-sm text-muted">Estamos registrando o {nomeDoc} assinado. Isso leva alguns segundos.</p>
          </Cartao>
        ) : (
          <ClicksignEmbutido
            signatarioId={embutida.data.signatarioId}
            endpoint={embutida.data.endpoint}
            onAssinado={() => {
              setAssinouNaClicksign(true);
              toast.success('Contrato assinado! Agora é só retirar sua moto no ponto.');
            }}
          />
        )}
        <Botao variante="contorno" className="mt-3" onClick={() => void abrirPdf()}>
          Ver o {nomeDoc} (PDF)
        </Botao>
      </Tela>
    );
  }

  if (c.provedorAssinatura === 'CLICKSIGN') {
    return (
      <Tela voltar="/app" titulo="Assine pela Clicksign">
        <Cartao>
          <p className="text-sm text-muted">
            Enviamos o {nomeDoc} para assinatura eletrônica pela Clicksign. Abra o link que chegou no seu e-mail (ou WhatsApp), confira o documento e confirme com o código recebido.
          </p>
          <p className="mt-2 text-sm text-muted">Assim que você assinar, esta tela atualiza sozinha.</p>
        </Cartao>
        <div className="space-y-2">
          <Botao carregando={reenviar.isPending} onClick={() => reenviar.mutate(undefined)}>
            Reenviar link de assinatura
          </Botao>
          <Botao variante="contorno" onClick={() => void abrirPdf()}>
            Ver o {nomeDoc} (PDF)
          </Botao>
        </div>
      </Tela>
    );
  }

  if (etapa === 'assinatura') {
    return (
      <Tela titulo="Assine no quadro" sub="Use o dedo, como numa folha de papel." className="max-w-xl">
        <AssinaturaPad ref={pad} onMudar={aoMudarPad} />
        <div className="mt-3 space-y-2">
          <Botao variante="contorno" onClick={() => pad.current?.limpar()}>
            Limpar
          </Botao>
          <label className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-white px-5 font-semibold text-brand-navy focus-within:ring-2 focus-within:ring-brand-blue">
            <input type="file" accept="image/*" capture="user" className="sr-only" onChange={(e) => void lerSelfie(e.target.files?.[0])} />
            {selfie ? <CheckCircle2 className="h-5 w-5 text-success" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
            {selfie ? 'Selfie adicionada (trocar)' : 'Adicionar selfie (opcional)'}
          </label>
          <Botao disabled={padVazio} carregando={assinar.isPending} onClick={() => assinar.mutate(pad.current?.exportar() ?? '')}>
            Confirmar assinatura
          </Botao>
          <Botao variante="texto" onClick={() => setEtapa('leitura')}>
            Voltar ao texto
          </Botao>
        </div>
        <p className="mt-3 text-center text-xs text-muted">Registramos data e hora, IP, aparelho e localização como evidências, com o hash SHA-256 do documento.</p>
      </Tela>
    );
  }

  return (
    <Tela voltar="/app" titulo={c.tipo === 'CONTRATO' ? 'Contrato de locação' : 'Aditivo de renovação'} sub="Leia até o fim para assinar." className="pb-56">
      <article className="rounded-2xl border border-border bg-white p-4 text-[15px] leading-relaxed text-brand-navy shadow-sm">
        <TextoContrato texto={c.conteudoRenderizado ?? ''} />
        <div ref={fimTexto} aria-hidden className="h-px" />
      </article>
      <button type="button" onClick={() => void abrirPdf()} className="mx-auto mt-3 flex min-h-11 items-center gap-2 px-3 text-sm font-semibold text-brand-blue">
        <FileText className="h-4 w-4" aria-hidden /> Ver em PDF
      </button>

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-border bg-white px-4 py-3">
        <div className="mx-auto max-w-xl">
          {!leu && (
            <p className="mb-2 text-center text-sm text-muted" role="status">
              Role até o fim do texto para continuar
            </p>
          )}
          <label className={`mb-2 flex min-h-11 items-start gap-3 text-sm text-brand-navy ${leu ? 'cursor-pointer' : 'opacity-50'}`}>
            <input type="checkbox" disabled={!leu} checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-brand-blue" />
            Li integralmente e concordo com os termos deste {nomeDoc}.
          </label>
          <Botao disabled={!leu || !aceite} onClick={() => setEtapa('assinatura')}>
            Assinar
          </Botao>
        </div>
      </div>
    </Tela>
  );
}
