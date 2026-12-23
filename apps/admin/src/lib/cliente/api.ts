import { criarApi, criarTokenStore } from '@/lib/api';

/** Empresa do webapp (login e cadastro do cliente). */
export const TENANT_SLUG = process.env.NEXT_PUBLIC_TENANT_SLUG ?? 'mobloc';

/** Sessão do cliente no webapp: separada da sessão da equipe no painel, no mesmo navegador. */
export const tokenCliente = criarTokenStore('mobloc.cliente.token');
export const apiCliente = criarApi(tokenCliente, '/app/entrar');

/** Envia um arquivo (foto da câmera ou da galeria) como multipart `file`. */
export function enviarArquivo<T>(path: string, arquivo: Blob, query?: Record<string, string>, nome = 'foto.jpg') {
  const form = new FormData();
  form.append('file', arquivo, nome);
  return apiCliente<T>(path, { form, query });
}

/** Só volta para telas do próprio webapp depois do login (nada de redirecionar para fora). */
export function destinoSeguro(v: string | null): string {
  return v && /^\/app(\/[\w-]+)*\/?$/.test(v) && !v.startsWith('/app/entrar') ? v : '/app';
}
