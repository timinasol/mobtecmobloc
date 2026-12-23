/** Recursos do navegador do celular usados pelo webapp (no lugar das bibliotecas nativas do app antigo). */

export interface Coordenadas {
  lat: number;
  lng: number;
}

/** Localização atual; `null` se a pessoa negar ou o aparelho não responder a tempo. */
export function localizacaoAtual(timeoutMs = 15_000): Promise<Coordenadas | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}

/** Reduz a foto da câmera (as de celular passam de 5 MB) antes de enviar. */
export async function comprimirImagem(arquivo: Blob, ladoMax = 1600, qualidade = 0.8): Promise<Blob> {
  if (!arquivo.type.startsWith('image/')) return arquivo;
  const bitmap = await createImageBitmap(arquivo).catch(() => null);
  if (!bitmap) return arquivo;
  const escala = Math.min(1, ladoMax / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', qualidade));
  return blob ?? arquivo;
}

/** Baixa um conteúdo gerado na hora como arquivo (ex.: exportação LGPD). */
export function baixarArquivo(conteudo: BlobPart, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
