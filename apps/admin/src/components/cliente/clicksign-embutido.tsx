'use client';
import { useEffect, useRef, useState } from 'react';
import { Carregando } from '@/components/cliente/ui';

/** Widget de assinatura embutida da Clicksign (versão publicada na documentação oficial). */
const SCRIPT = 'https://cdn-public-library.clicksign.com/embedded/embedded.min-2.1.0.js';

interface WidgetClicksign {
  endpoint: string;
  origin: string;
  mount(id: string): void;
  unmount(): void;
  on(evento: 'loaded' | 'signed' | 'resized', fn: (e?: { data?: { height?: number } }) => void): void;
}
declare global {
  interface Window {
    Clicksign?: new (signerId: string) => WidgetClicksign;
  }
}

let carregamento: Promise<void> | null = null;
function carregarScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.Clicksign) return Promise.resolve();
  carregamento ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      carregamento = null;
      reject(new Error('Não deu para carregar a assinatura da Clicksign.'));
    };
    document.head.appendChild(s);
  });
  return carregamento;
}

/**
 * Assinatura do contrato dentro do app: o documento e a confirmação aparecem aqui mesmo,
 * no quadro da Clicksign; a assinatura tem a mesma validade jurídica do link por e-mail.
 */
export function ClicksignEmbutido({ signatarioId, endpoint, onAssinado }: { signatarioId: string; endpoint: string; onAssinado: () => void }) {
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'erro'>('carregando');
  const [altura, setAltura] = useState(640);
  const assinado = useRef(onAssinado);
  assinado.current = onAssinado;

  useEffect(() => {
    let widget: WidgetClicksign | null = null;
    let ativo = true;
    carregarScript()
      .then(() => {
        if (!ativo || !window.Clicksign) return;
        widget = new window.Clicksign(signatarioId);
        widget.endpoint = endpoint;
        widget.origin = window.location.origin;
        widget.mount('clicksign-container');
        widget.on('loaded', () => setEstado('pronto'));
        widget.on('signed', () => assinado.current());
        widget.on('resized', (e) => e?.data?.height && setAltura(Math.max(480, e.data.height)));
        // Sem o evento "loaded" em 15 s, mostra o quadro mesmo assim.
        setTimeout(() => ativo && setEstado((v) => (v === 'carregando' ? 'pronto' : v)), 15_000);
      })
      .catch(() => ativo && setEstado('erro'));
    return () => {
      ativo = false;
      widget?.unmount();
    };
  }, [signatarioId, endpoint]);

  return (
    <div>
      {estado === 'carregando' && <Carregando linhas={4} />}
      {estado === 'erro' && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-danger">Não deu para abrir a assinatura agora. Confira a internet e tente de novo.</p>}
      <div id="clicksign-container" style={{ height: altura }} className={estado === 'pronto' ? 'overflow-hidden rounded-2xl border border-border bg-white' : 'h-0 overflow-hidden'} />
    </div>
  );
}
