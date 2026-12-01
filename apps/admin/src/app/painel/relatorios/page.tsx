'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, Field, Input, PageHeader } from '@/components/ui/primitives';
import { baixar } from '@/lib/api';

const RELATORIOS = [
  { id: 'receita', titulo: 'Receita por modelo e plano', texto: 'Pagamentos confirmados no período.' },
  { id: 'inadimplencia', titulo: 'Inadimplência', texto: 'Faturas vencidas por cliente, com dias de atraso e status de bloqueio.' },
  { id: 'ocupacao', titulo: 'Ocupação e tempo médio', texto: 'Taxa de ocupação e duração média das locações por modelo.' },
  { id: 'km-rodado', titulo: 'Km rodado', texto: 'Diferença de hodômetro entre entrega e devolução.' },
  { id: 'manutencao', titulo: 'Custo de manutenção', texto: 'Ordens e custo por moto.' },
];

export default function RelatoriosPage() {
  const hoje = new Date().toISOString().slice(0, 10);
  const [p, setP] = useState({ de: new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10), ate: hoje });
  return (
    <>
      <PageHeader titulo="Relatórios" descricao="Exportação CSV (abre no Excel)" />
      <div className="mb-6 flex gap-3">
        <Field label="De"><Input type="date" value={p.de} onChange={(e) => setP({ ...p, de: e.target.value })} /></Field>
        <Field label="Até"><Input type="date" value={p.ate} onChange={(e) => setP({ ...p, ate: e.target.value })} /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {RELATORIOS.map((r) => (
          <Card key={r.id}>
            <h3 className="font-semibold">{r.titulo}</h3>
            <p className="mt-1 text-sm text-muted">{r.texto}</p>
            <Button className="mt-4" variant="outline" onClick={() => baixar(`/relatorios/${r.id}`, `${r.id}.csv`, { formato: 'csv', de: `${p.de}T00:00:00Z`, ate: `${p.ate}T23:59:59Z` })}><Download className="h-4 w-4" /> Baixar CSV</Button>
          </Card>
        ))}
      </div>
    </>
  );
}
