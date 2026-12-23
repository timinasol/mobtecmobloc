import type { Metadata } from 'next';
import { Poppins } from 'next/font/google';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import { Providers } from './providers';

const poppins = Poppins({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], style: ['normal', 'italic'], variable: '--font-poppins', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Mobloc — Locação de motos elétricas', template: '%s · Mobloc' },
  description: 'Aluguel de motos elétricas sem CNH em Araguari/MG. Planos por dia, fim de semana, semana, quinzena e mês. Fale pelo WhatsApp.',
  icons: { icon: '/logo-mobloc.png' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={poppins.variable} suppressHydrationWarning>
      <body>
        {/* Marca que há JS: só então os elementos [data-reveal] começam ocultos. */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
