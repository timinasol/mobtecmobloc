'use client';
import Link from 'next/link';
import { ShieldOff } from 'lucide-react';
import type { Permissao } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { MENU } from './sidebar';

/** Telas que pedem mais do que a permissão da tela do menu. */
const EXTRAS: Array<{ href: string; permissoes: Permissao[] }> = [
  { href: '/painel/vistorias/nova', permissoes: ['vistorias.realizar'] },
  { href: '/painel/clientes/novo', permissoes: ['clientes.cadastrar'] },
];

/** Permissões que a tela pede (qualquer uma basta), pelo endereço. Sem regra conhecida: livre. */
export function permissoesDaTela(caminho: string): Permissao[] | null {
  const extra = EXTRAS.find((e) => caminho === e.href || caminho.startsWith(`${e.href}/`));
  if (extra) return extra.permissoes;
  const item = MENU.filter((m) => (m.href === '/painel' ? caminho === '/painel' : caminho === m.href || caminho.startsWith(`${m.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return item?.permissoes ?? null;
}

export function SemAcesso() {
  return (
    <Card className="mx-auto mt-10 max-w-md text-center">
      <ShieldOff className="mx-auto h-8 w-8 text-gray-400" aria-hidden />
      <h1 className="mt-3 text-lg font-semibold text-brand-navy">Seu perfil não tem acesso a esta tela</h1>
      <p className="mt-1 text-sm text-gray-500">Peça ao administrador para liberar em Configurações → Permissões.</p>
      <Link href="/painel" className="mt-4 inline-block"><Button variant="outline">Voltar ao início</Button></Link>
    </Card>
  );
}
