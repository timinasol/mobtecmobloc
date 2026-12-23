'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Sidebar } from '@/components/layout/sidebar';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAvisosEquipe } from '@/components/layout/avisos';
import { permissoesDaTela, SemAcesso } from '@/components/layout/sem-acesso';

export default function PainelLayout({ children }: { children: ReactNode }) {
  const { usuario, carregando, tem, permissoesCarregadas } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!carregando && !usuario) router.replace('/login');
  }, [carregando, usuario, router]);
  // Log de acesso: cada tela aberta fica registrada para o usuário (Configurações → Atividade).
  const tela = usePathname();
  useEffect(() => {
    if (usuario && tela) void api('/auth/tela', { body: { tela } }).catch(() => undefined);
  }, [usuario, tela]);
  // Toda movimentação chega em tempo real em qualquer tela, com som (components/layout/avisos.tsx).
  useAvisosEquipe();
  if (carregando || !usuario) return <div className="flex h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-blue" /></div>;
  const exigidas = tela ? permissoesDaTela(tela) : null;
  const semAcesso = permissoesCarregadas && !!exigidas && !tem(...exigidas);
  return (
    <div className="lg:flex">
      <Sidebar />
      <main className="min-h-screen min-w-0 flex-1 px-4 pb-8 pt-20 lg:h-screen lg:overflow-y-auto lg:p-8">{!permissoesCarregadas && exigidas ? <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-brand-blue" aria-label="Carregando" /></div> : semAcesso ? <SemAcesso /> : children}</main>
    </div>
  );
}
