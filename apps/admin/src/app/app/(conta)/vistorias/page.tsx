'use client';
import { Cartao, Carregando, Tela, Vazio } from '@/components/cliente/ui';
import { useGet } from '@/lib/cliente/hooks';
import { rotulo } from '@/lib/rotulos';
import { brl, dataHora } from '@/lib/utils';

interface Vistoria {
  id: string;
  tipo: string;
  realizadaEm: string;
  bateriaPercentual: number | null;
  hodometroKm: number | null;
  checklistItens: Array<{ item: string; ok: boolean; observacao?: string | null }>;
  fotos: Array<{ id: string; posicao: string; url: string }>;
  avarias: Array<{ id: string; item: string; descricao: string; valorCentavos: number }>;
}

export default function Vistorias() {
  const { data, isLoading } = useGet<Vistoria[]>('/me/vistorias');
  return (
    <Tela titulo="Vistorias" sub="Registros de entrega e devolução da sua moto" voltar="/app/perfil">
      {isLoading ? (
        <Carregando linhas={2} />
      ) : !data?.length ? (
        <Vazio titulo="Nenhuma vistoria ainda" texto="A vistoria é feita com você na retirada e na devolução da moto." />
      ) : (
        data.map((v) => (
          <Cartao key={v.id}>
            <p className="font-semibold text-brand-navy">
              {v.tipo === 'ENTREGA' ? 'Entrega' : 'Devolução'} · {dataHora(v.realizadaEm)}
            </p>
            <p className="text-sm text-muted">
              Bateria {v.bateriaPercentual ?? '—'}% · {v.hodometroKm ?? '—'} km
            </p>
            {!!v.fotos.length && (
              <ul className="my-3 flex gap-2 overflow-x-auto pb-1">
                {v.fotos.map((f) => (
                  <li key={f.id} className="shrink-0">
                    <a href={f.url} target="_blank" rel="noreferrer" className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
                      {/* URL assinada do storage */}
                      <img src={f.url} alt={`Foto: ${rotulo(f.posicao)}`} className="h-24 w-24 rounded-lg object-cover" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {v.checklistItens.map((c) => (
              <div key={c.item} className="flex items-center justify-between gap-3 border-b border-border py-2 text-sm last:border-0">
                <span className="text-muted">{rotulo(c.item)}</span>
                <span className={c.ok ? 'font-semibold text-success' : 'font-semibold text-danger'}>{c.ok ? 'OK' : c.observacao || 'Problema'}</span>
              </div>
            ))}
            {v.avarias.map((a) => (
              <p key={a.id} className="mt-1 text-sm text-danger">
                Avaria: {a.descricao} — {brl(a.valorCentavos)}
              </p>
            ))}
          </Cartao>
        ))
      )}
    </Tela>
  );
}
