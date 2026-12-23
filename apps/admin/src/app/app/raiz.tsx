'use client';
import { useEffect, type ReactNode } from 'react';
import { ClienteAuthProvider } from '@/lib/cliente/auth';
import { registrarServiceWorker } from '@/lib/cliente/push';

export function ClienteRaiz({ children }: { children: ReactNode }) {
  useEffect(() => {
    void registrarServiceWorker();
  }, []);
  return (
    <ClienteAuthProvider>
      <div className="min-h-dvh bg-bg text-brand-navy">{children}</div>
    </ClienteAuthProvider>
  );
}
