import { Alert } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export function useGet<T>(path: string | null, query?: Record<string, string | undefined>) {
  return useQuery<T>({ queryKey: [path, query], queryFn: () => api<T>(path!, { query }), enabled: !!path });
}

export function useAcao<B, R>(fn: (b: B) => Promise<R>, { sucesso, onSucesso }: { sucesso?: string; onSucesso?: (r: R) => void } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      void qc.invalidateQueries();
      if (sucesso) Alert.alert('Pronto!', sucesso);
      onSucesso?.(r);
    },
    onError: (e) => Alert.alert('Ops', (e as Error).message),
  });
}
