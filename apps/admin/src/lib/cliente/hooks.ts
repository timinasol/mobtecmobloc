'use client';
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { API_URL } from '@/lib/api';
import { apiCliente, tokenCliente } from './api';

type Query = Record<string, string | undefined>;

export function useGet<T>(path: string | null, query?: Query, opts: { refetchInterval?: number } = {}) {
  return useQuery<T>({ queryKey: ['cliente', path, query], queryFn: () => apiCliente<T>(path!, { query }), enabled: !!path, ...opts });
}

/** Ação com aviso de sucesso/erro; recarrega os dados da tela ao terminar. */
export function useAcao<B, R>(fn: (b: B) => Promise<R>, { sucesso, onSucesso }: { sucesso?: string; onSucesso?: (r: R) => void } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['cliente'] });
      if (sucesso) toast.success(sucesso);
      onSucesso?.(r);
    },
    onError: (e) => toast.error((e as Error).message),
  });
}

let socket: Socket | null = null;
let tokenDoSocket: string | null = null;

function getSocket(): Socket | null {
  const token = tokenCliente.get();
  if (!token) return null;
  if (socket && tokenDoSocket !== token) {
    socket.disconnect();
    socket = null;
  }
  if (!socket) {
    socket = io(API_URL, { auth: { token }, transports: ['websocket'], reconnection: true });
    tokenDoSocket = token;
  }
  return socket;
}

/** Evento em tempo real (pagamento confirmado, resposta do chat...) enquanto a tela estiver aberta. */
export function useTempoReal<T>(evento: string, handler: (payload: T) => void) {
  useEffect(() => {
    const s = getSocket();
    if (!s) return;
    s.on(evento, handler);
    return () => {
      s.off(evento, handler);
    };
  }, [evento, handler]);
}
