import { MapPin, Navigation, Phone } from 'lucide-react';
import { Cartao } from './ui';

export interface PontoRetirada {
  nome: string;
  endereco: string;
  lat: string | number;
  lng: string | number;
  telefone: string | null;
  horario: string | null;
}

const link = 'inline-flex min-h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2';

/** Onde retirar (e devolver) a moto, com rota no mapa e atalho para ligar. */
export function LocalRetirada({ ponto, titulo = 'Local de retirada' }: { ponto: PontoRetirada | null | undefined; titulo?: string }) {
  if (!ponto) {
    return (
      <Cartao>
        <h2 className="mb-1 text-sm font-semibold text-brand-navy">{titulo}</h2>
        <p className="text-sm text-muted">A central combina com você onde retirar a moto.</p>
      </Cartao>
    );
  }
  // O link do Google Maps abre o app de mapas do celular quando ele existe.
  const rota = `https://www.google.com/maps/dir/?api=1&destination=${Number(ponto.lat)},${Number(ponto.lng)}`;
  return (
    <Cartao>
      <h2 className="mb-2 text-sm font-semibold text-brand-navy">{titulo}</h2>
      <div className="flex items-start gap-3">
        <MapPin className="mt-0.5 h-6 w-6 shrink-0 text-brand-blue" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold text-brand-navy">{ponto.nome}</p>
          <p className="text-sm text-muted">{ponto.endereco}</p>
          {ponto.horario && <p className="text-sm text-muted">Funciona {ponto.horario}</p>}
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <a href={rota} target="_blank" rel="noreferrer" className={`${link} bg-brand-blue text-white`}>
          <Navigation className="h-5 w-5" aria-hidden /> Como chegar
        </a>
        {ponto.telefone && (
          <a href={`tel:${ponto.telefone.replace(/\D/g, '')}`} className={`${link} border border-border bg-white text-brand-navy`}>
            <Phone className="h-5 w-5" aria-hidden /> Ligar
          </a>
        )}
      </div>
    </Cartao>
  );
}
