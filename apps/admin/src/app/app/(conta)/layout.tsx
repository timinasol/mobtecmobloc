'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { CreditCard, Headset, Bike, User, Zap } from 'lucide-react';
import { Carregando } from '@/components/cliente/ui';
import { useCliente } from '@/lib/cliente/auth';
import { renovarPush } from '@/lib/cliente/push';
import { cn } from '@/lib/utils';

const ABAS = [
  { href: '/app', rotulo: 'Minha moto', icone: Zap, ativa: (p: string) => p === '/app' || p.startsWith('/app/checkin') || p.startsWith('/app/contrato') || p.startsWith('/app/renovar') },
  { href: '/app/motos', rotulo: 'Motos', icone: Bike, ativa: (p: string) => p.startsWith('/app/motos') },
  { href: '/app/pagamentos', rotulo: 'Pagamentos', icone: CreditCard, ativa: (p: string) => p.startsWith('/app/pagamentos') },
  { href: '/app/suporte', rotulo: 'Suporte', icone: Headset, ativa: (p: string) => p.startsWith('/app/suporte') },
  { href: '/app/perfil', rotulo: 'Perfil', icone: User, ativa: (p: string) => p.startsWith('/app/perfil') || p.startsWith('/app/verificacao') || p.startsWith('/app/vistorias') || p.startsWith('/app/notificacoes') },
];

/** Área logada do locatário: sem sessão, vai para o login e volta para cá depois. */
export default function ContaLayout({ children }: { children: ReactNode }) {
  const { usuario, carregando } = useCliente();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!carregando && !usuario) router.replace(`/app/entrar?voltar=${encodeURIComponent(pathname)}`);
  }, [carregando, usuario, router, pathname]);

  useEffect(() => {
    if (usuario) void renovarPush().catch(() => undefined);
  }, [usuario]);

  if (carregando || !usuario) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-6">
        <Carregando />
      </div>
    );
  }

  return (
    <>
      <div className="pb-[calc(4.5rem+env(safe-area-inset-bottom))]">{children}</div>
      <nav aria-label="Menu principal" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-xl">
          {ABAS.map((a) => {
            const ativa = a.ativa(pathname);
            const Icone = a.icone;
            return (
              <li key={a.href} className="flex-1">
                <Link
                  href={a.href}
                  aria-current={ativa ? 'page' : undefined}
                  className={cn(
                    'flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-blue',
                    ativa ? 'text-brand-blue' : 'text-muted',
                  )}
                >
                  <Icone className="h-6 w-6" aria-hidden />
                  {a.rotulo}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
