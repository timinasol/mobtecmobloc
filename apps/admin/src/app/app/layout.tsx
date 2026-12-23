import type { Metadata, Viewport } from 'next';
import { ClienteRaiz } from './raiz';

export const metadata: Metadata = {
  title: { default: 'Mobloc — sua moto elétrica', template: '%s · Mobloc' },
  description: 'Alugue, pague e acompanhe sua moto elétrica Mobloc pelo celular.',
  manifest: '/app.webmanifest',
  applicationName: 'Mobloc',
  appleWebApp: { capable: true, title: 'Mobloc', statusBarStyle: 'default' },
  icons: { icon: '/webapp/icone-192.png', apple: '/webapp/apple-touch-icon.png' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#2B3A58',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

/** Webapp do locatário (antes era o app Android/iOS). */
export default function AppClienteLayout({ children }: { children: React.ReactNode }) {
  return <ClienteRaiz>{children}</ClienteRaiz>;
}
