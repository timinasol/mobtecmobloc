'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Input, PageHeader, Select } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { Status } from '@/components/status';
import { useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { data } from '@/lib/utils';

interface Cliente { id: string; nome: string; email: string; cpf: string | null; telefone: string | null; createdAt: string; clienteProfile: { statusKyc: string; score: number; listaRestritiva: boolean } | null }

export default function ClientesPage() {
  const router = useRouter();
  const [f, setF] = useState({ busca: '', statusKyc: '', page: 1 });
  const { data: r, isLoading } = useGet<Paginado<Cliente>>('/clientes', f);
  return (
    <>
      <PageHeader titulo="Clientes" descricao="Cadastro, análise de KYC e lista restritiva" />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Input placeholder="Nome, e-mail ou CPF" value={f.busca} onChange={(e) => setF({ ...f, busca: e.target.value, page: 1 })} />
        <Select value={f.statusKyc} onChange={(e) => setF({ ...f, statusKyc: e.target.value, page: 1 })}>
          <option value="">Todos os KYC</option>
          {['EM_ANALISE', 'PENDENTE', 'APROVADO', 'REPROVADO'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      <Tabela carregando={isLoading} linhas={r?.data} chave={(c) => c.id} onClick={(c) => router.push(`/painel/clientes/${c.id}`)} colunas={[
        { titulo: 'Nome', render: (c) => <>{c.nome}{c.clienteProfile?.listaRestritiva && <span className="ml-2 text-xs text-danger">● restrito</span>}</> },
        { titulo: 'CPF', render: (c) => c.cpf ?? '—' },
        { titulo: 'Contato', render: (c) => <span className="text-xs">{c.email}<br />{c.telefone}</span> },
        { titulo: 'KYC', render: (c) => <Status valor={c.clienteProfile?.statusKyc} /> },
        { titulo: 'Score', render: (c) => c.clienteProfile?.score ?? '—' },
        { titulo: 'Cadastro', render: (c) => data(c.createdAt) },
      ]} />
      <Paginacao meta={r?.meta} onPage={(page) => setF({ ...f, page })} />
    </>
  );
}
