/** Cliente HTTP da API Mobloc (token JWT no localStorage). */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3333';
const TOKEN_KEY = 'mobloc.token';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

/**
 * "Manter conectado" guarda o acesso no localStorage (sobrevive a fechar o navegador);
 * sem ele, fica no sessionStorage e some ao fechar a janela.
 */
export const tokenStore = {
  get: () => (typeof window === 'undefined' ? null : window.localStorage.getItem(TOKEN_KEY) ?? window.sessionStorage.getItem(TOKEN_KEY)),
  set: (t: string, lembrar = true) => {
    tokenStore.clear();
    (lembrar ? window.localStorage : window.sessionStorage).setItem(TOKEN_KEY, t);
  },
  clear: () => {
    window.localStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(TOKEN_KEY);
  },
};

type Query = Record<string, string | number | boolean | undefined | null>;

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; query?: Query; form?: FormData; raw?: boolean } = {}): Promise<T> {
  const url = new URL(`/api/v1${path}`, API_URL);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  const token = tokenStore.get();
  const res = await fetch(url, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (res.status === 401 && typeof window !== 'undefined' && !path.startsWith('/auth')) {
    tokenStore.clear();
    window.location.href = '/login';
  }
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { error?: { code: string; message: string; details?: unknown } } | null;
    throw new ApiError(res.status, j?.error?.code ?? 'ERRO', j?.error?.message ?? `Erro ${res.status}`, j?.error?.details);
  }
  if (opts.raw) return (await res.blob()) as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Baixa um arquivo autenticado (CSV de relatórios etc.). */
export async function baixar(path: string, nome: string, query?: Query) {
  const blob = await api<Blob>(path, { query, raw: true });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  a.click();
  URL.revokeObjectURL(a.href);
}

export interface Paginado<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}
