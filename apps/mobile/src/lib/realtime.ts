import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL, tokenStore } from './api';

let socket: Socket | null = null;

export async function getSocket() {
  if (socket) return socket;
  const token = await tokenStore.get();
  if (!token) return null;
  socket = io(API_URL, { auth: { token }, transports: ['websocket'] });
  return socket;
}

export function useRealtime<T>(evento: string, handler: (p: T) => void) {
  useEffect(() => {
    let s: Socket | null = null;
    void getSocket().then((x) => {
      s = x;
      s?.on(evento, handler);
    });
    return () => {
      s?.off(evento, handler);
    };
  }, [evento, handler]);
}
