import { apiCliente } from './api';

/**
 * Notificações do navegador (Web Push). No Android e no computador funcionam direto no navegador;
 * no iPhone só depois de instalar o webapp na tela de início (iOS 16.4+). O WhatsApp e o e-mail
 * continuam chegando de qualquer jeito.
 */
export type EstadoPush = 'indisponivel' | 'instalar-iphone' | 'bloqueado' | 'desligado' | 'ligado';

const SW = '/sw-app.js';

export const ehIphone = () => typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
export const instalado = () =>
  typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

const suporta = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Registra o service worker do webapp (também habilita "instalar" no Android). */
export async function registrarServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register(SW, { scope: '/app' }).catch(() => null);
}

export async function estadoPush(): Promise<EstadoPush> {
  if (!suporta()) return ehIphone() && !instalado() ? 'instalar-iphone' : 'indisponivel';
  if (Notification.permission === 'denied') return 'bloqueado';
  const reg = await navigator.serviceWorker.getRegistration('/app');
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'ligado' : 'desligado';
}

function chaveParaBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const bin = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function enviarInscricao(sub: PushSubscription) {
  const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) throw new Error('O navegador não devolveu a inscrição completa.');
  await apiCliente('/me/push/inscricoes', { body: { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } } });
}

/** Pede a permissão (precisa vir de um toque do usuário) e inscreve este aparelho. */
export async function ativarPush(): Promise<EstadoPush> {
  if (!suporta()) return estadoPush();
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') return permissao === 'denied' ? 'bloqueado' : 'desligado';
  const reg = (await registrarServiceWorker()) ?? (await navigator.serviceWorker.ready);
  const { chavePublica } = await apiCliente<{ chavePublica: string }>('/me/push/config');
  let sub = await reg.pushManager.getSubscription();
  // Chave do servidor mudou (ex.: troca do JWT_SECRET): refaz a inscrição.
  const atual = sub?.options.applicationServerKey;
  if (sub && atual && new Uint8Array(atual).toString() !== chaveParaBytes(chavePublica).toString()) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chavePublica) });
  await enviarInscricao(sub);
  return 'ligado';
}

/** Já com permissão dada: renova a inscrição ao abrir o webapp (o navegador pode trocá-la). */
export async function renovarPush() {
  if (!suporta() || Notification.permission !== 'granted') return;
  await ativarPush();
}

export async function cancelarPush() {
  if (!suporta()) return;
  const reg = await navigator.serviceWorker.getRegistration('/app');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await apiCliente('/me/push/inscricoes', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => undefined);
  await sub.unsubscribe();
}
