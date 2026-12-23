'use client';
import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL, tokenStore } from './api';

let socket: Socket | null = null;
let tokenDoSocket: string | null = null;

/**
 * Conexão única de tempo real do painel. Se o login mudou (saiu e entrou com outro usuário, ou sessão renovada),
 * a conexão antiga é fechada e outra abre com o token novo — sem isso, os avisos paravam de chegar.
 */
export function getSocket(): Socket | null {
  if (typeof window === 'undefined') return null;
  const token = tokenStore.get();
  if (!token) return null;
  if (socket && tokenDoSocket !== token) {
    socket.disconnect();
    socket = null;
  }
  if (!socket) {
    tokenDoSocket = token;
    // websocket primeiro; se um proxy no caminho não deixar, cai para polling em vez de ficar sem avisos.
    socket = io(API_URL, { auth: { token }, transports: ['websocket', 'polling'], tryAllTransports: true, reconnection: true });
  }
  return socket;
}

/** Assina um evento do Socket.IO enquanto o componente estiver montado. */
export function useRealtime<T>(evento: string, handler: (payload: T) => void) {
  useEffect(() => {
    const s = getSocket();
    if (!s) return;
    s.on(evento, handler);
    return () => {
      s.off(evento, handler);
    };
  }, [evento, handler]);
}
