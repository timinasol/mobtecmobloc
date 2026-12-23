'use client';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MotoNome } from '@/components/moto';
import { PageHeader } from '@/components/ui/primitives';
import { Tabela } from '@/components/ui/table';
import { useGet } from '@/hooks/use-api';
import { dataHora } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { ExcluirSelecionados, useSelecaoLote } from '@/components/excluir-lote';

interface Vistoria { id: string; tipo: string; locacaoId: string; chassiConferido: string; realizadaEm: string; bateriaPercentual: number | null; hodometroKm: number | null; moto: { nome: string; cor: string; chassi: string; modelo: string }; vistoriador: { nome: string }; _count: { avarias: number; fotos: number } }

export default function VistoriasPage() {
  const { data, isLoading } = useGet<{ data: Vistoria[] }>('/vistorias', { pageSize: 50 });
  const { tem } = useAuth();
  const podeExcluir = tem('vistorias.excluir');
  const sel = useSelecaoLote(data?.data, (v) => v.id, (v) => `${v.tipo === 'ENTREGA' ? 'Entrega' : 'Devolução'} · ${[v.moto.nome || v.moto.modelo, v.moto.cor].filter(Boolean).join(' ')} · ${dataHora(v.realizadaEm)}`);
  return (
    <>
      <PageHeader titulo="Vistorias" descricao="Entrega e devolução vinculadas ao chassi, com fotos, checklist e assinatura" acoes={tem('vistorias.realizar') && <Link href="/painel/vistorias/nova"><Button><Plus className="h-4 w-4" /> Nova vistoria</Button></Link>} />
      <Tabela carregando={isLoading} linhas={data?.data} chave={(v) => v.id} selecao={podeExcluir ? sel.selecao : undefined} colunas={[
        { titulo: 'Data', render: (v) => dataHora(v.realizadaEm) },
        { titulo: 'Tipo', render: (v) => v.tipo === 'ENTREGA' ? '📦 Entrega' : '↩️ Devolução' },
        { titulo: 'Moto', render: (v) => <MotoNome moto={v.moto} chassi /> },
        { titulo: 'Bateria / km', render: (v) => `${v.bateriaPercentual ?? '—'}% · ${v.hodometroKm ?? '—'} km` },
        { titulo: 'Fotos', render: (v) => v._count.fotos },
        { titulo: 'Avarias', render: (v) => v._count.avarias ? <span className="text-danger">{v._count.avarias}</span> : 0 },
        { titulo: 'Vistoriador', render: (v) => v.vistoriador.nome },
        { titulo: '', render: (v) => <Link className="text-xs text-brand-blue" href={`/painel/locacoes/${v.locacaoId}`}>locação</Link> },
      ]} />
      {podeExcluir && (
        <ExcluirSelecionados caminho="/vistorias" marcados={sel.marcados} definir={sel.definir} nome={sel.nome} entidade={['vistoria', 'vistorias', 'a']} invalidar={['/vistorias']}
          regra="Só sai vistoria de locação encerrada, cancelada ou excluída. Com a locação em andamento, a vistoria é a prova da entrega da moto e fica. Avarias cobradas continuam no financeiro." />
      )}
    </>
  );
}
