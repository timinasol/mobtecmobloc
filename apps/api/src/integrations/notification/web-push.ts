import { createECDH, createHash } from 'node:crypto';
import webpush from 'web-push';

/** Aparelho inscrito para notificações do navegador (PushSubscription do webapp). */
export interface InscricaoPush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface ChavesVapid {
  publica: string;
  privada: string;
  /** "mailto:..." ou URL do site: o serviço de push usa para contato. */
  assunto: string;
}

/** O serviço de push respondeu que a inscrição não existe mais (aparelho desinstalou ou revogou). */
export class InscricaoPushExpirada extends Error {
  constructor(public readonly endpoint: string) {
    super('Inscrição de push expirada');
  }
}

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Chaves VAPID. Com WEB_PUSH_PUBLIC_KEY/WEB_PUSH_PRIVATE_KEY no .env, usa essas; sem elas, deriva um
 * par fixo do JWT_SECRET, para a API e o worker assinarem igual sem configuração extra. Trocar o
 * JWT_SECRET troca as chaves: os aparelhos voltam a se inscrever sozinhos ao abrir o webapp.
 */
export function chavesVapid(cfg: { publica?: string; privada?: string; assunto?: string; segredo: string; appUrl: string }): ChavesVapid {
  const assunto = cfg.assunto || (cfg.appUrl.startsWith('https://') ? cfg.appUrl : 'mailto:nao-responda@mobloc.local');
  if (cfg.publica && cfg.privada) return { publica: cfg.publica, privada: cfg.privada, assunto };
  // Escalar P-256 a partir do segredo. O hash é sempre < ordem da curva na prática (probabilidade ~2^-32 de não ser).
  const privada = createHash('sha256').update(`mobloc-vapid:${cfg.segredo}`).digest();
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(privada);
  return { publica: b64url(ecdh.getPublicKey()), privada: b64url(privada), assunto };
}

/** Envia uma notificação para um aparelho. Inscrição expirada (404/410) lança `InscricaoPushExpirada`. */
export async function enviarWebPush(vapid: ChavesVapid, inscricao: InscricaoPush, payload: { titulo: string; corpo: string; dados?: Record<string, unknown> }) {
  try {
    await webpush.sendNotification(
      { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
      JSON.stringify(payload),
      { vapidDetails: { subject: vapid.assunto, publicKey: vapid.publica, privateKey: vapid.privada }, TTL: 60 * 60 * 24, timeout: 8000, urgency: 'high' },
    );
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) throw new InscricaoPushExpirada(inscricao.endpoint);
    throw err;
  }
}

/** Chaves VAPID a partir das variáveis de ambiente da API. */
export const vapidDoEnv = (env: { WEB_PUSH_PUBLIC_KEY?: string; WEB_PUSH_PRIVATE_KEY?: string; WEB_PUSH_SUBJECT?: string; JWT_SECRET: string; APP_URL: string }) =>
  chavesVapid({ publica: env.WEB_PUSH_PUBLIC_KEY, privada: env.WEB_PUSH_PRIVATE_KEY, assunto: env.WEB_PUSH_SUBJECT, segredo: env.JWT_SECRET, appUrl: env.APP_URL });
