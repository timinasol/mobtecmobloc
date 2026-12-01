'use client';
import dynamic from 'next/dynamic';

/** Leaflet acessa `window` — carregado só no cliente. */
export const Mapa = dynamic(() => import('./mapa-frota'), {
  ssr: false,
  loading: () => <div className="h-[480px] animate-pulse rounded-xl bg-slate-200" />,
});
export type { PontoMoto, CercaMapa } from './mapa-frota';
