'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Input, PageHeader, Select } from '@/components/ui/primitives';
import { Paginacao, Tabela } from '@/components/ui/table';
import { ExcluirSelecionados, useSelecaoLote } from '@/components/excluir-lote';
import { Status } from '@/components/status';
import { useGet } from '@/hooks/use-api';
import type { Paginado } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, data } from '@/lib/utils';

interface Cliente { id: string; nome: string; email: string; cpf: string | null; telefone: string | null; createdAt: string; clienteProfile: { statusKyc: string; score: number; listaRestritiva: boolean } | null }

export default function ClientesPage() {
  const router = useRouter();
  const { tem } = useAuth();
  const [f, setF] = useState({ busca: '', statusKyc: '', page: 1 });
  const { data: r, isLoading } = useGet<Paginado<Cliente>>('/clientes', f);
  const podeExcluir = tem('clientes.excluir');
  const sel = useSelecaoLote(r?.data, (c) => c.id, (c) => [c.nome, c.cpf].filter(Boolean).join(' · '));
  return (
    <>
      <PageHeader
        titulo="Clientes"
        descricao="Cadastro, análise de KYC e lista restritiva"
        acoes={tem('clientes.cadastrar') && (
          <Link href="/painel/clientes/novo" className={cn(buttonVariants(), "min-h-11")}><UserPlus className="h-4 w-4" aria-hidden /> Cadastrar cliente</Link>
        )}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Input placeholder="Nome, e-mail ou CPF" value={f.busca} onChange={(e) => setF({ ...f, busca: e.target.value, page: 1 })} />
        <Select value={f.statusKyc} onChange={(e) => setF({ ...f, statusKyc: e.target.value, page: 1 })}>
          <option value="">Todos os KYC</option>
          {['EM_ANALISE', 'PENDENTE', 'APROVADO', 'REPROVADO'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      <Tabela carregando={isLoading} linhas={r?.data} chave={(c) => c.id} selecao={podeExcluir ? sel.selecao : undefined} onClick={(c) => router.push(`/painel/clientes/${c.id}`)} colunas={[
        { titulo: 'Nome', render: (c) => <>{c.nome}{c.clienteProfile?.listaRestritiva && <span className="ml-2 text-xs text-danger">● restrito</span>}</> },
        { titulo: 'CPF', render: (c) => c.cpf ?? '—' },
        { titulo: 'Contato', render: (c) => <span className="text-xs">{c.email}<br />{c.telefone}</span> },
        { titulo: 'KYC', render: (c) => <Status valor={c.clienteProfile?.statusKyc} /> },
        { titulo: 'Score', render: (c) => c.clienteProfile?.score ?? '—' },
        { titulo: 'Cadastro', render: (c) => data(c.createdAt) },
      ]} />
      <Paginacao meta={r?.meta} onPage={(page) => setF({ ...f, page })} />
      {podeExcluir && (
        <ExcluirSelecionados caminho="/clientes" marcados={sel.marcados} definir={sel.definir} nome={sel.nome} entidade={['cliente', 'clientes', 'o']} invalidar={['/clientes']}
          regra="Apaga os dados pessoais e os documentos de cada um (LGPD). Locações, pagamentos e contratos ficam no financeiro, sem o nome. Quem tem locação em andamento, reserva ativa ou cobrança em aberto fica." />
      )}
    </>
  );
}
