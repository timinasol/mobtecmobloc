'use client';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import {
  avancarDesafio,
  INSTRUCAO_DESAFIO,
  MENSAGEM_PROBLEMA,
  novoEstado,
  problemaRosto,
  rostoFrontal,
  sortearDesafios,
  type EstadoDesafio,
  type LeituraRosto,
  type ProvaVida,
} from '@mobloc/shared';
import { Aviso, Botao, BotaoLink, Cartao, Tela } from '@/components/cliente/ui';
import { apiCliente, enviarArquivo } from '@/lib/cliente/api';
import { useGet } from '@/lib/cliente/hooks';
import { criarDetector, leituraDoResultado } from '@/lib/cliente/rosto';

/**
 * Verificação de identidade: só a selfie, com prova de vida no próprio celular (MediaPipe).
 * A câmera frontal analisa os quadros, pede desafios sorteados (piscar, sorrir, virar o rosto) e só
 * tira a selfie final com o rosto de frente depois de todos cumpridos. A equipe aprova no painel.
 */
const TEMPO_LIMITE_MS = 45_000;
const INTERVALO_MS = 90;

type Fase = 'inicio' | 'camera' | 'enviando' | 'enviado';

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Verificacao() {
  const { data: enviados } = useGet<Array<{ tipo: string; provaVidaOk: boolean }>>('/me/documentos');
  const jaVerificado = !!enviados?.some((d) => d.tipo === 'SELFIE' && d.provaVidaOk);
  const [fase, setFase] = useState<Fase>('inicio');
  const [instrucao, setInstrucao] = useState('');
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');
  const [passo, setPasso] = useState({ atual: 0, total: 3 });
  const video = useRef<HTMLVideoElement>(null);
  const ativo = useRef(false);
  const stream = useRef<MediaStream | null>(null);
  const detector = useRef<FaceLandmarker | null>(null);

  function pararCamera() {
    ativo.current = false;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }

  useEffect(
    () => () => {
      pararCamera();
      detector.current?.close();
    },
    [],
  );

  async function comecar() {
    setErro('');
    setAviso('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setErro('Este navegador não abre a câmera. Abra o Mobloc no Chrome (Android) ou no Safari (iPhone).');
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    } catch {
      setErro('Libere a câmera para este site (cadeado ao lado do endereço) e tente de novo.');
      return;
    }
    setInstrucao('');
    setFase('camera');
  }

  // Com a tela da câmera montada: liga o vídeo, carrega o detector e roda a verificação.
  useEffect(() => {
    if (fase !== 'camera' || ativo.current) return;
    const v = video.current;
    if (!v || !stream.current) return;
    ativo.current = true;
    v.srcObject = stream.current;
    void (async () => {
      try {
        await v.play();
        detector.current ??= await criarDetector();
        await verificar(v, detector.current);
      } catch (e) {
        if (!ativo.current) return;
        pararCamera();
        setFase('inicio');
        const msg = (e as Error).message;
        setErro(
          msg === 'TEMPO'
            ? 'Não deu tempo. Procure um lugar bem iluminado, tire óculos escuros ou boné e tente de novo.'
            : `Não deu para concluir a verificação (${msg}). Tente de novo ou faça no balcão com a equipe.`,
        );
      }
    })();
    // Roda uma vez por abertura da câmera.
  }, [fase]);

  async function verificar(v: HTMLVideoElement, det: FaceLandmarker) {
    const desafios = sortearDesafios(2);
    const total = desafios.length + 1;
    const inicio = Date.now();
    let quadros = 0;
    let ultimoTempo = 0;

    const ler = async (): Promise<LeituraRosto> => {
      await esperar(INTERVALO_MS);
      if (!ativo.current) throw new Error('CANCELADO');
      if (Date.now() - inicio > TEMPO_LIMITE_MS) throw new Error('TEMPO');
      const agora = Math.max(performance.now(), ultimoTempo + 1);
      ultimoTempo = agora;
      const leitura = leituraDoResultado(det.detectForVideo(v, agora), v.videoWidth, v.videoHeight);
      quadros++;
      const problema = problemaRosto(leitura);
      setAviso(problema ? MENSAGEM_PROBLEMA[problema] : '');
      return leitura;
    };

    for (const [i, desafio] of desafios.entries()) {
      setPasso({ atual: i + 1, total });
      setInstrucao(INSTRUCAO_DESAFIO[desafio]);
      let estado: EstadoDesafio = novoEstado(desafio);
      while (!estado.concluido) estado = avancarDesafio(estado, await ler());
    }

    setPasso({ atual: total, total });
    setInstrucao('Agora olhe para a câmera, sem sorrir');
    // Três quadros seguidos de frente: evita pegar a foto no meio de um movimento.
    let seguidos = 0;
    while (seguidos < 3) seguidos = rostoFrontal(await ler()) ? seguidos + 1 : 0;

    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')?.drawImage(v, 0, 0);
    const selfie = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    if (!selfie) throw new Error('foto não gerada');

    pararCamera();
    setFase('enviando');
    const provaVida: ProvaVida = { versao: 'web-1', desafios, quadrosAnalisados: quadros, duracaoMs: Date.now() - inicio, concluidaEm: new Date().toISOString() };
    try {
      await enviarArquivo('/me/documentos', selfie, { tipo: 'SELFIE', provaVida: JSON.stringify(provaVida) }, 'selfie.jpg');
      await apiCliente('/me/kyc/enviar', { body: {} });
      setFase('enviado');
    } catch (e) {
      setFase('inicio');
      setErro(`Não deu para enviar a selfie: ${(e as Error).message}`);
    }
  }

  if (fase === 'camera') {
    return (
      <div className="fixed inset-0 z-50 bg-brand-navy" role="dialog" aria-modal aria-label="Selfie de verificação">
        {/* Espelhado, como um espelho: mais natural para encaixar o rosto. A foto enviada não é espelhada. */}
        <video ref={video} playsInline muted className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <div className="h-[340px] w-[260px] rounded-[50%] border-4 border-white" />
        </div>
        <div className="absolute inset-x-4 top-[calc(1rem+env(safe-area-inset-top))] mx-auto max-w-md rounded-2xl bg-brand-navy/90 p-4 text-white ring-1 ring-white/40">
          <p className="text-sm opacity-90">
            Passo {passo.atual || 1} de {passo.total}
          </p>
          <p className="mt-1 text-2xl font-bold" aria-live="assertive">
            {instrucao || 'Preparando a câmera…'}
          </p>
          {aviso && (
            <p className="mt-2 font-semibold text-brand-yellow" aria-live="polite">
              {aviso}
            </p>
          )}
        </div>
        <div className="absolute inset-x-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] mx-auto max-w-md">
          <Botao
            variante="contorno"
            onClick={() => {
              pararCamera();
              setFase('inicio');
            }}
          >
            Cancelar
          </Botao>
        </div>
      </div>
    );
  }

  if (fase === 'enviando') {
    return (
      <Tela titulo="Enviando sua selfie…" sub="Isso leva só alguns segundos.">
        <div className="h-24 animate-pulse rounded-2xl bg-white motion-reduce:animate-none" aria-busy="true" />
      </Tela>
    );
  }

  if (fase === 'enviado' || jaVerificado) {
    return (
      <Tela titulo="Selfie enviada!" sub="A equipe confere seu cadastro e avisa você assim que for aprovado." voltar="/app">
        <CheckCircle2 className="mx-auto mb-4 h-16 w-16 text-success" aria-hidden />
        <div className="space-y-2">
          <BotaoLink href="/app">Ir para o início</BotaoLink>
          {jaVerificado && fase !== 'enviado' && (
            <Botao variante="contorno" onClick={() => void comecar()}>
              Refazer a selfie
            </Botao>
          )}
        </div>
        {erro && <Aviso>{erro}</Aviso>}
      </Tela>
    );
  }

  return (
    <Tela titulo="Verifique sua identidade" sub="Só uma selfie, sem documento. Ela é criptografada e usada apenas para conferir que é você." voltar="/app">
      <Cartao>
        <h2 className="font-semibold text-brand-navy">Como funciona</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Encaixe o rosto no círculo, com boa luz.</li>
          <li>Faça os gestos que aparecerem na tela (piscar, sorrir ou virar o rosto).</li>
          <li>Olhe para a câmera: a selfie é tirada sozinha.</li>
        </ol>
        <p className="mt-2 text-sm text-muted">Tire óculos escuros, boné e máscara. Foto de foto ou de tela não passa.</p>
      </Cartao>
      {erro && <Aviso>{erro}</Aviso>}
      <Botao onClick={() => void comecar()}>Tirar selfie</Botao>
    </Tela>
  );
}
