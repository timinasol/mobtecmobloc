'use client';
import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/button';
import { MotoNome } from '@/components/moto';
import { Badge, PageHeader, Select } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import { dataHora } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

interface Alerta { id: string; tipo: string; severidade: string; mensagem: string; resolvido: boolean; criadoEm: string; moto: { nome: string; cor: string; chassi: string; modelo: string } | null }
interface Lista { data: Alerta[]; meta: { page: number; pageSize: number; total: number; totalPages: number }; abertosPorTipo: Record<string, number> }
const TIPOS = ['SAIDA_CERCA', 'ENTRADA_AREA_PROIBIDA', 'BATERIA_BAIXA', 'RASTREADOR_OFFLINE', 'MOVIMENTO_SEM_LOCACAO', 'MOVIMENTO_COM_BLOQUEIO', 'BLOQUEIO_PENDENTE', 'INADIMPLENCIA', 'VIOLACAO', 'LOCACAO_VENCIDA', 'DEVOLUCAO_NO_PONTO'];

export default function AlertasPage() {
  const { tem } = useAuth();
  const [f, setF] = useState({ tipo: '', resolvido: 'false', page: 1 });
  const { data, isLoading, refetch } = useGet<Lista>('/alertas', f);
  useRealtime('alerta', useCallback(() => void refetch(), [refetch]));
  const resolver = useAcao((id: string) => post(`/alertas/${id}/resolver`, {}), { sucesso: 'Alerta resolvido' });
  return (
    <>
      <PageHeader titulo="Central de alertas" descricao="Atualiza em tempo real" />
      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(data?.abertosPorTipo ?? {}).map(([t, n]) => <Badge key={t} tom="amarelo">{rotulo(t)}: {n}</Badge>)}
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value, page: 1 })}><option value="">Todos os tipos</option>{TIPOS.map((t) => <option key={t} value={t}>{rotulo(t)}</option>)}</Select>
        <Select value={f.resolvido} onChange={(e) => setF({ ...f, resolvido: e.target.value, page: 1 })}><option value="false">Abertos</option><option value="true">Resolvidos</option><option value="">Todos</option></Select>
      </div>
      <Tabela carregando={isLoading} linhas={data?.data} chave={(a) => a.id} vazio="Nenhum alerta 🎉" colunas={[
        { titulo: 'Quando', render: (a) => dataHora(a.criadoEm) },
        { titulo: 'Severidade', render: (a) => <Status valor={a.severidade} /> },
        { titulo: 'Tipo', render: (a) => <span className="text-xs">{rotulo(a.tipo)}</span> },
        { titulo: 'Moto', render: (a) => <MotoNome moto={a.moto} /> },
        { titulo: 'Mensagem', render: (a) => a.mensagem },
        { titulo: '', render: (a) => !a.resolvido && tem('alertas.resolver') && <Button size="sm" variant="outline" onClick={() => resolver.mutate(a.id)}>Resolver</Button> },
      ]} />
      <Paginacao meta={data?.meta} onPage={(page) => setF({ ...f, page })} />
    </>
  );
}
