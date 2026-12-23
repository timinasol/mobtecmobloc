/**
 * Check-in pelo QR Code colado na moto. A etiqueta leva só um token aleatório (nada de chassi
 * ou IMEI), num link que abre o webapp: `https://<painel>/app/checkin/<token>`. A câmera comum do
 * celular já abre o link. Etiquetas antigas (`mobloc://checkin/<token>`, do app nativo) continuam
 * valendo quando lidas pelo leitor do webapp.
 */
export const PREFIXO_QR_CHECKIN = 'mobloc://checkin/';
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

/** Link gravado no QR. `appUrl` = endereço do painel (o webapp fica em /app). */
export function textoQrCheckin(token: string, appUrl: string): string {
  return `${appUrl.replace(/\/+$/, '')}/app/checkin/${token}`;
}

/** Extrai o token de um QR lido (aceita o link do webapp, o link antigo do app ou o token puro). */
export function lerQrCheckin(texto: string): string | null {
  const t = texto.trim();
  const m = t.match(/(?:^mobloc:\/\/checkin\/|^https?:\/\/[^\s/]+(?:\/[^\s?#]*)?\/checkin\/)([^/?#\s]+)\/?(?:[?#].*)?$/i);
  const token = m ? m[1]! : t;
  return TOKEN.test(token) ? token : null;
}

export type ItemCheckin = 'CADASTRO' | 'RESERVA' | 'CONTRATO' | 'PAGAMENTO' | 'VISTORIA';
export const ROTULO_ITEM_CHECKIN: Record<ItemCheckin, string> = {
  CADASTRO: 'Cadastro aprovado',
  RESERVA: 'Reserva confirmada',
  CONTRATO: 'Contrato assinado',
  PAGAMENTO: 'Pagamento confirmado',
  VISTORIA: 'Vistoria de entrega feita',
};

/** Tempo restante em contagem regressiva: `2d 05:12:08`, `05:12:08`, `12:08`. */
export function contagemRegressiva(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  const hms = h > 0 || d > 0 ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
  return d > 0 ? `${d}d ${hms}` : hms;
}

/** Percentual do período que ainda resta (100 → 0), com uma casa decimal. */
export function percentualRestante(inicio: number, fim: number, agora: number): number {
  const total = fim - inicio;
  if (total <= 0) return 0;
  const resta = Math.min(Math.max(0, fim - agora), total);
  return Math.round((resta / total) * 1000) / 10;
}
