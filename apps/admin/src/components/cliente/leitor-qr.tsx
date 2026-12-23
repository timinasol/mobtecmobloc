'use client';
import { useEffect, useRef, useState } from 'react';
import { Botao } from './ui';

interface DetectorNativo {
  detect: (fonte: CanvasImageSource) => Promise<Array<{ rawValue: string }>>;
}
type ConstrutorDetector = new (opts: { formats: string[] }) => DetectorNativo;

/**
 * Leitor de QR Code pela câmera traseira. Usa o leitor do próprio navegador (Chrome/Android) quando
 * existe; senão decodifica os quadros com jsQR (Safari/iPhone).
 */
export function LeitorQr({ onLer, onCancelar }: { onLer: (texto: string) => void; onCancelar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [erro, setErro] = useState('');
  const lerRef = useRef(onLer);
  lerRef.current = onLer;

  useEffect(() => {
    let ativo = true;
    let stream: MediaStream | null = null;
    let quadro = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    async function iniciar() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErro('Este navegador não abre a câmera. Use a câmera do celular para ler o QR Code da moto.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch {
        setErro('Libere a câmera para este site (cadeado ao lado do endereço) e tente de novo.');
        return;
      }
      const v = video.current;
      if (!v || !ativo) return;
      v.srcObject = stream;
      await v.play().catch(() => undefined);

      const Nativo = (window as unknown as { BarcodeDetector?: ConstrutorDetector }).BarcodeDetector;
      const detector = Nativo ? new Nativo({ formats: ['qr_code'] }) : null;
      const jsQR = detector ? null : (await import('jsqr')).default;

      const ler = async () => {
        if (!ativo) return;
        if (v.readyState >= 2 && v.videoWidth) {
          try {
            let texto: string | undefined;
            if (detector) {
              texto = (await detector.detect(v))[0]?.rawValue;
            } else if (jsQR && ctx) {
              // Lê uma versão menor do quadro: mais rápido e o QR continua legível.
              const escala = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
              canvas.width = Math.round(v.videoWidth * escala);
              canvas.height = Math.round(v.videoHeight * escala);
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              texto = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data;
            }
            if (texto && ativo) {
              ativo = false;
              lerRef.current(texto);
              return;
            }
          } catch {
            /* quadro ilegível: tenta o próximo */
          }
        }
        quadro = window.setTimeout(() => void ler(), 200);
      };
      void ler();
    }
    void iniciar();
    return () => {
      ativo = false;
      window.clearTimeout(quadro);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal aria-label="Leitor de QR Code">
      <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
        <div className="h-64 w-64 rounded-3xl border-4 border-brand-yellow" />
      </div>
      <div className="relative mt-auto space-y-3 p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <p className="text-center text-base font-semibold text-white" role="status">
          {erro || 'Aponte para o QR Code colado na moto'}
        </p>
        <Botao variante="contorno" onClick={onCancelar}>
          Cancelar
        </Botao>
      </div>
    </div>
  );
}
