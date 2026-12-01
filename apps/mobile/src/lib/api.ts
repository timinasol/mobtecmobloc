import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; tenantSlug?: string };
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? extra.apiUrl ?? 'http://localhost:3333';
export const TENANT_SLUG = process.env.EXPO_PUBLIC_TENANT_SLUG ?? extra.tenantSlug ?? 'mobloc';
const TOKEN = 'mobloc.token';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

let tokenCache: string | null = null;
let onUnauthorized: (() => void) | null = null;

/** Token JWT guardado no Keychain/Keystore (expo-secure-store). */
export const tokenStore = {
  async get() {
    if (tokenCache) return tokenCache;
    tokenCache = await SecureStore.getItemAsync(TOKEN);
    return tokenCache;
  },
  async set(t: string) {
    tokenCache = t;
    await SecureStore.setItemAsync(TOKEN, t);
  },
  async clear() {
    tokenCache = null;
    await SecureStore.deleteItemAsync(TOKEN);
  },
  onUnauthorized(fn: () => void) {
    onUnauthorized = fn;
  },
};

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData; query?: Record<string, string | undefined> } = {}): Promise<T> {
  const qs = new URLSearchParams(Object.entries(opts.query ?? {}).filter(([, v]) => v !== undefined) as Array<[string, string]>).toString();
  const token = await tokenStore.get();
  const res = await fetch(`${API_URL}/api/v1${path}${qs ? `?${qs}` : ''}`, {
    method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (res.status === 401 && !path.startsWith('/auth')) onUnauthorized?.();
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { error?: { code: string; message: string; details?: unknown } } | null;
    throw new ApiError(res.status, j?.error?.code ?? 'ERRO', j?.error?.message ?? `Erro ${res.status}`, j?.error?.details);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Envia arquivo local (uri da câmera/galeria) via multipart. */
export async function enviarArquivo<T>(path: string, uri: string, query?: Record<string, string>, mime = 'image/jpeg') {
  const form = new FormData();
  form.append('file', { uri, name: uri.split('/').pop() ?? 'foto.jpg', type: mime } as unknown as Blob);
  return api<T>(path, { form, query });
}
