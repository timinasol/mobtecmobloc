'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus, Satellite } from 'lucide-react';
import type { MotoResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { MotoNome } from '@/components/moto';
import { Dialog } from '@/components/ui/dialog';
import { Input, PageHeader, Select } from '@/components/ui/primitives';
import { MotoForm } from '@/components/moto-form';
import { ImportarTraccar } from '@/components/importar-traccar';
import { Paginacao, Tabela } from '@/components/ui/table';
import { Bateria, Status } from '@/components/status';
import { useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dataHora } from '@/lib/utils';

const STATUS = ['', 'DISPONIVEL', 'RESERVADA', 'LOCADA', 'MANUTENCAO', 'BLOQUEADA', 'SINISTRADA', 'INATIVA'];

export default function FrotaPage() {
  const router = useRouter();
  const { tem } = useAuth();
  const [filtros, setFiltros] = useState({ status: '', busca: '', modelo: '', page: 1 });
  const [novo, setNovo] = useState(false);
  const [importar, setImportar] = useState(false);
  const { data, isLoading } = useGet<Paginado<MotoResponse>>('/motos', { ...filtros, pageSize: 20 });

  return (
    <>
      <PageHeader
        titulo="Frota"
        descricao="Ache a moto pelo nome e pela cor; o chassi (VIN) fica como identificação"
        acoes={tem('motos.gerenciar') && (
          <>
            <Button variant="outline" onClick={() => setImportar(true)}><Satellite className="h-4 w-4" aria-hidden /> Importar do Traccar</Button>
            <Button onClick={() => setNovo(true)}><Plus className="h-4 w-4" aria-hidden /> Cadastrar moto</Button>
          </>
        )}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Input placeholder="Buscar nome, cor, modelo, chassi ou identificador" value={filtros.busca} onChange={(e) => setFiltros({ ...filtros, busca: e.target.value, page: 1 })} />
        <Input placeholder="Modelo" value={filtros.modelo} onChange={(e) => setFiltros({ ...filtros, modelo: e.target.value, page: 1 })} />
        <Select value={filtros.status} onChange={(e) => setFiltros({ ...filtros, status: e.target.value, page: 1 })}>
          {STATUS.map((s) => <option key={s} value={s}>{s || 'Todos os status'}</option>)}
        </Select>
      </div>
      <Tabela
        carregando={isLoading}
        linhas={data?.data}
        chave={(m) => m.id}
        onClick={(m) => router.push(`/painel/frota/${m.id}`)}
        colunas={[
          { titulo: 'Moto', render: (m) => <MotoNome moto={m} /> },
          { titulo: 'Chassi', render: (m) => <span className="font-mono text-xs">{m.chassi}</span> },
          { titulo: 'Status', render: (m) => <span className="flex gap-1"><Status valor={m.status} />{m.bloqueada && m.status !== 'BLOQUEADA' && <Status valor="BLOQUEADA" />}</span> },
          { titulo: 'Bateria', render: (m) => <Bateria valor={m.bateriaAtual} /> },
          { titulo: 'Identificador', render: (m) => <span className="font-mono text-xs">{m.imeiRastreador ?? '—'}</span> },
          { titulo: 'Última comunicação', render: (m) => dataHora(m.ultimaComunicacaoEm) },
        ]}
      />
      <Paginacao meta={data?.meta} onPage={(page) => setFiltros({ ...filtros, page })} />
      <NovaMoto aberto={novo} onFechar={() => setNovo(false)} />
      <Dialog aberto={importar} onFechar={() => setImportar(false)} titulo="Importar moto do Traccar" largura="max-w-xl">
        {importar && <ImportarTraccar onFechar={() => setImportar(false)} />}
      </Dialog>
    </>
  );
}

function NovaMoto({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  return (
    <Dialog aberto={aberto} onFechar={onFechar} titulo="Cadastrar moto" largura="max-w-xl">
      {aberto && <MotoForm onFechar={onFechar} />}
    </Dialog>
  );
}
