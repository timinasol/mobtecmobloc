'use client';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';

type Query = Record<string, string | number | boolean | undefined | null>;

export function useGet<T>(path: string | null, query?: Query, opts: { refetchInterval?: number } = {}) {
  return useQuery<T>({
    queryKey: [path, query],
    queryFn: () => api<T>(path!, { query }),
    enabled: !!path,
    refetchInterval: opts.refetchInterval,
  });
}

/** Mutação com toast de sucesso/erro e invalidação de queries. */
export function useAcao<TBody = unknown, TResp = unknown>(
  fn: (body: TBody) => Promise<TResp>,
  { sucesso, invalidar = [] as QueryKey[], onSucesso }: { sucesso?: string; invalidar?: QueryKey[]; onSucesso?: (r: TResp) => void } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      if (sucesso) toast.success(sucesso);
      if (invalidar.length) invalidar.forEach((k) => void qc.invalidateQueries({ queryKey: k }));
      else void qc.invalidateQueries();
      onSucesso?.(r);
    },
    onError: (e) => {
      const msg = e instanceof ApiError ? e.message : (e as Error).message;
      toast.error(msg, { description: e instanceof ApiError ? e.code : undefined });
    },
  });
}

export const post = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body ?? {} });
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body });
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const del = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'DELETE', ...(body === undefined ? {} : { body }) });
