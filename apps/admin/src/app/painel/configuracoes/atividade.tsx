'use client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Eye, KeyRound, LogIn, LogOut, MousePointerClick } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, Field, Select } from '@/components/ui/primitives';
import { MENU } from '@/components/layout/sidebar';
import { api } from '@/lib/api';
import { rotulo } from '@/lib/rotulos';
import { dataHora } from '@/lib/utils';

interface Item {
  id: string;
  origem: 'ACESSO' | 'ACAO';
  tipo: string;
  descricao: string | null;
  entidade: string | null;
  entidadeId: string | null;
  ip: string | null;
  dispositivo: string | null;
  criadoEm: string;
  usuario: { id: string; nome: string; role: string } | null;
}
type Tipo = '' | 'ACESSOS' | 'TELAS' | 'ACOES';
interface Pagina { data: Item[]; proximo: string | null; equipe?: Array<{ id: string; nome: string; role: string; ativo: boolean }> }

/** Nome da tela a partir da rota (/painel/locacoes/abc → "Locações · detalhe"). */
function nomeTela(rota: string) {
  const item = [...MENU].sort((a, b) => b.href.length - a.href.length).find((m) => rota === m.href || rota.startsWith(`${m.href}/`));
  if (!item) return rota;
  const resto = rota.slice(item.href.length).split('/').filter(Boolean);
  if (!resto.length) return item.rotulo;
  return `${item.rotulo} · ${resto[0] === 'novo' || resto[0] === 'nova' ? 'novo cadastro' : 'detalhe'}`;
}

/** Navegador e sistema, legíveis (sem a string inteira do user-agent). */
function nomeDispositivo(ua: string | null) {
  if (!ua) return null;
  const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const so = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : null;
  return so ? `${nav} · ${so}` : nav;
}

function descrever(i: Item): { icone: typeof LogIn; texto: string; tom: string } {
  if (i.origem === 'ACAO') return { icone: MousePointerClick, texto: `${rotulo(i.tipo)}${i.entidade ? ` · ${rotulo(i.entidade)}` : ''}`, tom: 'text-brand-blue' };
  switch (i.tipo) {
    case 'LOGIN': return { icone: LogIn, texto: i.descricao === 'Manter conectado' ? 'Entrou (manter conectado)' : 'Entrou', tom: 'text-success' };
    case 'LOGIN_FALHOU': return { icone: KeyRound, texto: i.descricao === 'Usuário inativo' ? 'Tentou entrar com usuário inativo' : 'Errou a senha', tom: 'text-danger' };
    case 'LOGOUT': return { icone: LogOut, texto: 'Saiu', tom: 'text-muted' };
    default: return { icone: Eye, texto: `Abriu ${nomeTela(i.descricao ?? '')}`, tom: 'text-muted' };
  }
}

export function Atividade({ usuarioId, onUsuario }: { usuarioId: string; onUsuario: (id: string) => void }) {
  const [tipo, setTipo] = useState<Tipo>('');
  const q = useInfiniteQuery({
    queryKey: ['atividades', usuarioId, tipo],
    queryFn: ({ pageParam }) => api<Pagina>('/admin/atividades', { query: { usuarioId, tipo, antes: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.proximo ?? undefined,
  });
  const equipe = q.data?.pages[0]?.equipe ?? [];
  const itens = q.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <Field label="Pessoa">
          <Select value={usuarioId} onChange={(e) => onUsuario(e.target.value)}>
            <option value="">Toda a equipe</option>
            {equipe.map((u) => <option key={u.id} value={u.id}>{u.nome} ({rotulo(u.role)}){u.ativo ? '' : ' · inativo'}</option>)}
          </Select>
        </Field>
        <Field label="Mostrar">
          <Select value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
            <option value="">Tudo</option>
            <option value="ACESSOS">Entradas, saídas e senha errada</option>
            <option value="TELAS">Telas abertas</option>
            <option value="ACOES">Ações (o que alterou)</option>
          </Select>
        </Field>
      </div>
      <Card className="divide-y divide-border p-0">
        {q.isLoading && <p className="p-4 text-sm text-muted">Carregando atividade…</p>}
        {!q.isLoading && !itens.length && <p className="p-4 text-sm text-muted">Nenhuma atividade registrada com esse filtro.</p>}
        {itens.map((i) => {
          const d = descrever(i);
          const disp = nomeDispositivo(i.dispositivo);
          return (
            <div key={`${i.origem}-${i.id}`} className="flex items-start gap-3 px-4 py-3">
              <d.icone className={`mt-0.5 h-4 w-4 shrink-0 ${d.tom}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm"><span className="font-medium">{i.usuario?.nome ?? 'Sistema'}</span> · {d.texto}</p>
                <p className="text-xs text-muted">{dataHora(i.criadoEm)}{i.ip ? ` · IP ${i.ip}` : ''}{disp ? ` · ${disp}` : ''}</p>
              </div>
            </div>
          );
        })}
      </Card>
      {q.hasNextPage && <div className="mt-4 flex justify-center"><Button variant="outline" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Carregar mais</Button></div>}
      <p className="mt-3 text-xs text-muted">Registramos cada entrada (com IP e navegador), senha errada, saída e tela aberta. As alterações feitas aparecem como ações; o detalhe de cada uma fica na aba Auditoria.</p>
    </>
  );
}
