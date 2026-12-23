import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { LeituraRosto } from '@mobloc/shared';

/**
 * Detector de rosto do webapp (MediaPipe Face Landmarker, rodando no próprio celular).
 * Os arquivos (WebAssembly e modelo) são servidos pelo painel em /mediapipe — nada sai do aparelho.
 */
export async function criarDetector(): Promise<FaceLandmarker> {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  const opcoes = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: '/mediapipe/face_landmarker.task', delegate },
    runningMode: 'VIDEO' as const,
    numFaces: 2,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
  // GPU é mais rápido; aparelhos sem WebGL caem para a CPU.
  return FaceLandmarker.createFromOptions(fileset, opcoes('GPU')).catch(() => FaceLandmarker.createFromOptions(fileset, opcoes('CPU')));
}

const limitar = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Converte o resultado do MediaPipe para a leitura usada pelas regras de prova de vida (`shared/prova-vida`).
 * As probabilidades de olho aberto e sorriso são reescaladas: o MediaPipe dá "piscada" e "sorriso" em
 * escalas mais baixas que o ML Kit do app antigo, para o qual os limiares foram calibrados.
 */
export function leituraDoResultado(r: FaceLandmarkerResult, largura: number, altura: number): LeituraRosto {
  const rostos = r.faceLandmarks.length;
  if (!rostos) return { rostos: 0 };
  const pontos = r.faceLandmarks[0]!;
  let minX = 1;
  let maxX = 0;
  for (const p of pontos) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }
  const tamanho = ((maxX - minX) * largura) / Math.min(largura, altura);

  const notas = new Map((r.faceBlendshapes[0]?.categories ?? []).map((c) => [c.categoryName, c.score]));
  // Piscada 0,1 ou menos = olho bem aberto; 0,55 ou mais = fechado.
  const olho = (piscada: number | undefined) => limitar(1 - ((piscada ?? 0) - 0.1) / 0.45);
  const sorriso = limitar((((notas.get('mouthSmileLeft') ?? 0) + (notas.get('mouthSmileRight') ?? 0)) / 2) / 0.6);

  // Giro do rosto (eixo vertical) pela matriz de transformação 4x4 (coluna a coluna).
  const m = r.facialTransformationMatrixes?.[0]?.data;
  let yaw: number | undefined;
  if (m && m.length >= 11) {
    yaw = (Math.atan2(m[8]!, m[10]!) * 180) / Math.PI;
  } else {
    // Sem matriz: compara a ponta do nariz (1) com as laterais do rosto (234 e 454).
    const nariz = pontos[1];
    const esq = pontos[234];
    const dir = pontos[454];
    if (nariz && esq && dir) {
      const meio = (esq.x + dir.x) / 2;
      yaw = ((nariz.x - meio) / Math.max(0.01, Math.abs(dir.x - esq.x))) * 90;
    }
  }

  return { rostos, tamanho, olhoEsquerdo: olho(notas.get('eyeBlinkLeft')), olhoDireito: olho(notas.get('eyeBlinkRight')), sorriso, yaw };
}
