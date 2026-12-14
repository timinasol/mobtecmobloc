import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// O token vem na URL: não deixa vazar para outros sites nem para buscadores.
export const metadata: Metadata = { title: 'Criar senha · Mobloc', referrer: 'no-referrer', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
