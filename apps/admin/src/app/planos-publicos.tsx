'use client';
import { useQuery } from '@tanstack/react-query';
import { API_URL } from '@/lib/api';
import { brl } from '@/lib/utils';

interface PlanoPublico {
  id: string;
  nome: string;
  tipo: string;
  duracaoDias: number;
  valorCentavos: number;
  caucaoCentavos: number;
  franquiaKm: number | null;
}

const SLUG = process.env.NEXT_PUBLIC_TENANT_SLUG ?? 'mobloc';

export function PlanosPublicos() {
  const { data, isError } = useQuery({
    queryKey: ['planos-publicos'],
    queryFn: async () => {
      const r = await fetch(`${API_URL}/api/v1/public/${SLUG}/planos`);
      if (!r.ok) throw new Error();
      return (await r.json()) as PlanoPublico[];
    },
  });
  if (isError) return <p className="mt-6 text-sm text-muted">Consulte os planos no app.</p>;
  return (
    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {(data ?? []).map((p, i) => (
        <div key={p.id} className={`rounded-2xl border bg-white p-6 ${i === 1 ? 'border-brand-blue ring-2 ring-brand-blue/20' : 'border-border'}`}>
          <p className="text-sm font-semibold text-muted">{p.nome}</p>
          <p className="mt-2 text-3xl font-bold">{brl(p.valorCentavos)}</p>
          <p className="text-sm text-muted">por {p.duracaoDias} dia(s)</p>
          <ul className="mt-4 space-y-1 text-sm">
            <li>Caução: {brl(p.caucaoCentavos)}</li>
            <li>{p.franquiaKm ? `Franquia de ${p.franquiaKm} km` : 'Km livre'}</li>
          </ul>
        </div>
      ))}
    </div>
  );
}
