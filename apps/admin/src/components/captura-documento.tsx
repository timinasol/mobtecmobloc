'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Estado = 'parada' | 'ligando' | 'ao-vivo' | 'erro';

const ACEITOS = 'image/jpeg,image/png,image/webp,application/pdf';

function mensagemErro(err: unknown): string {
  const nome = (err as { name?: string }).name;
  if (nome === 'NotAllowedError') return 'O navegador bloqueou a câmera. Libere o acesso no cadeado ao lado do endereço ou envie um arquivo.';
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return 'Nenhuma câmera encontrada neste computador. Envie um arquivo.';
  if (nome === 'NotReadableError') return 'A câmera está em uso por outro programa. Feche-o e tente de novo.';
  return 'Não deu para ligar a câmera. Envie um arquivo.';
}

/** Celular ou tablet: lá a foto sai pela câmera nativa do aparelho, não pela webcam do navegador. */
function ehCelular(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  if (nav.userAgentData?.mobile !== undefined) return nav.userAgentData.mobile || /iPad|Tablet|Android/i.test(nav.userAgent);
  // iPadOS se apresenta como Mac: denuncia pelo toque.
  return /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
}

/**
 * Foto do documento ou selfie. No computador: webcam ou arquivo. No celular: câmera do aparelho ou galeria.
 * Devolve o `File` pronto para enviar; a prévia fica no próprio componente.
 */
export function CapturaDocumento({ arquivo, onChange, selfie, invalido }: { arquivo: File | null; onChange: (f: File | null) => void; selfie: boolean; invalido?: boolean }) {
  const id = useId();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const inputCamera = useRef<HTMLInputElement>(null);
  const [celular, setCelular] = useState(false);
  useEffect(() => setCelular(ehCelular()), []);
  const [estado, setEstado] = useState<Estado>('parada');
  const [erro, setErro] = useState('');
  const [previa, setPrevia] = useState<string | null>(null);
  const temWebcam = !celular && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  // Zera o input depois de ler: escolher o mesmo arquivo de novo (após remover ou trocar o tipo) volta a disparar.
  const escolher = (e: { target: HTMLInputElement }) => {
    const f = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (f) onChange(f);
  };
  const limparInputs = () => {
    if (input.current) input.current.value = '';
    if (inputCamera.current) inputCamera.current.value = '';
  };

  const desligar = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => desligar, []);

  useEffect(() => {
    if (!arquivo || !arquivo.type.startsWith('image/')) {
      setPrevia(null);
      return;
    }
    const url = URL.createObjectURL(arquivo);
    setPrevia(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);

  async function ligar() {
    setErro('');
    setEstado('ligando');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: selfie ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      stream.current = s;
      onChange(null);
      setEstado('ao-vivo');
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
      });
    } catch (err) {
      desligar();
      setErro(mensagemErro(err));
      setEstado('erro');
    }
  }

  function fotografar() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')?.drawImage(v, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      onChange(new File([blob], `${selfie ? 'selfie' : 'documento'}-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      desligar();
      setEstado('parada');
    }, 'image/jpeg', 0.9);
  }

  function cancelarCamera() {
    desligar();
    setEstado('parada');
  }

  return (
    <div className={cn('rounded-lg border bg-white p-3', invalido ? 'border-danger' : 'border-border')}>
      {estado === 'ao-vivo' || estado === 'ligando' ? (
        <div className="grid gap-3">
          <div className="relative w-full max-w-md overflow-hidden rounded-lg bg-brand-navy">
            {/* Espelhado só na prévia, como num espelho; a foto sai sem espelhar. */}
            <video ref={video} playsInline muted aria-label="Imagem da câmera" className={cn('aspect-[4/3] w-full object-cover', selfie && '-scale-x-100')} />
            {estado === 'ligando' && <p className="absolute inset-0 flex items-center justify-center text-sm text-white">Ligando a câmera…</p>}
          </div>
          <p className="text-xs text-muted">{selfie ? 'Rosto inteiro no quadro, sem boné nem óculos escuros, com boa luz.' : 'Documento inteiro no quadro, sem reflexo, com os dados legíveis.'}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" onClick={fotografar} disabled={estado !== 'ao-vivo'}><Camera className="h-4 w-4" aria-hidden /> Tirar foto</Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={cancelarCamera}>Cancelar</Button>
          </div>
        </div>
      ) : arquivo ? (
        <div className="flex flex-wrap items-center gap-3">
          {previa ? (
            <img src={previa} alt={selfie ? 'Selfie do cliente' : 'Foto do documento'} className="h-24 w-32 rounded-md border border-border object-cover" />
          ) : (
            <span className="rounded-md border border-border px-3 py-2 text-sm">{arquivo.name}</span>
          )}
          <div className="flex flex-wrap gap-2">
            {(temWebcam || celular) && (
              <Button type="button" variant="outline" className="min-h-11" onClick={() => (celular ? inputCamera.current?.click() : ligar())}>
                <RefreshCw className="h-4 w-4" aria-hidden /> Tirar de novo
              </Button>
            )}
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => { onChange(null); limparInputs(); }}><X className="h-4 w-4" aria-hidden /> Remover</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            {temWebcam && <Button type="button" className="min-h-11" onClick={ligar}><Camera className="h-4 w-4" aria-hidden /> Usar a webcam</Button>}
            {celular && <Button type="button" className="min-h-11" onClick={() => inputCamera.current?.click()}><Camera className="h-4 w-4" aria-hidden /> Tirar foto</Button>}
            <Button type="button" variant="outline" className="min-h-11" onClick={() => input.current?.click()}>
              <Upload className="h-4 w-4" aria-hidden /> {celular ? 'Escolher da galeria' : 'Enviar arquivo'}
            </Button>
          </div>
          <p className="text-xs text-muted">Foto (JPG, PNG, WebP) ou PDF, até 10 MB.</p>
        </div>
      )}
      {/* Câmera nativa do celular (frontal para selfie, traseira para documento) e arquivo/galeria. */}
      <input ref={inputCamera} id={`${id}-camera`} type="file" accept="image/*" capture={selfie ? 'user' : 'environment'} className="sr-only" tabIndex={-1} aria-hidden onChange={escolher} />
      <input ref={input} id={`${id}-arquivo`} type="file" accept={ACEITOS} className="sr-only" tabIndex={-1} aria-hidden onChange={escolher} />
      {erro && <p role="alert" className="mt-2 text-xs text-danger">{erro}</p>}
    </div>
  );
}
