// Copia os arquivos WebAssembly do MediaPipe (prova de vida da selfie no webapp) para public/,
// servidos pelo próprio painel: nada de CDN de terceiros na hora de tirar a selfie.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const pacote = join(raiz, 'node_modules', '@mediapipe', 'tasks-vision');
const destino = join(raiz, 'public', 'mediapipe', 'wasm');
mkdirSync(destino, { recursive: true });
cpSync(join(pacote, 'wasm'), destino, { recursive: true });
if (!existsSync(join(raiz, 'public', 'mediapipe', 'face_landmarker.task'))) {
  console.error('Falta public/mediapipe/face_landmarker.task (modelo de rosto do MediaPipe).');
  process.exit(1);
}
console.log('MediaPipe copiado para public/mediapipe/wasm');
