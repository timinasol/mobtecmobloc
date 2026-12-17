'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Sidebar } from '@/components/layout/sidebar';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';

export default function PainelLayout({ children }: { children: ReactNode }) {
  const { usuario, carregando } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!carregando && !usuario) router.replace('/login');
  }, [carregando, usuario, router]);
  // Log de acesso: cada tela aberta fica registrada para o usuário (Configurações → Atividade).
  const tela = usePathname();
  useEffect(() => {
    if (usuario && tela) void api('/auth/tela', { body: { tela } }).catch(() => undefined);
  }, [usuario, tela]);
  // Alertas críticos chegam em tempo real em qualquer tela.
  useRealtime<{ mensagem: string; severidade: string }>('alerta', (a) => {
    if (a.severidade === 'CRITICO') toast.error(a.mensagem, { duration: 10_000 });
    else toast.warning(a.mensagem);
  });
  if (carregando || !usuario) return <div className="flex h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-blue" /></div>;
  return (
    <div className="lg:flex">
      <Sidebar />
      <main className="min-h-screen min-w-0 flex-1 px-4 pb-8 pt-20 lg:h-screen lg:overflow-y-auto lg:p-8">{children}</main>
    </div>
  );
}
