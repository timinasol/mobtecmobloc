'use client';
import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL, tokenStore } from './api';

let socket: Socket | null = null;

export function getSocket(): Socket | null {
  if (typeof window === 'undefined') return null;
  const token = tokenStore.get();
  if (!token) return null;
  if (!socket) socket = io(API_URL, { auth: { token }, transports: ['websocket'], reconnection: true });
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
