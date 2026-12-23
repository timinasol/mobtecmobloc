'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Permissao } from '@mobloc/shared';
import {
  AlertTriangle, BarChart3, Bike, ClipboardCheck, CreditCard, FileClock, Gauge, Headphones, LogOut, Map, Menu, X, MapPinned, Settings, ShieldAlert, Tags, Users, Wrench, CalendarRange, Hexagon, Undo2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { Sino } from './avisos';

export const MENU: Array<{ href: string; rotulo: string; icone: typeof Gauge; permissoes: Permissao[] }> = [
  { href: '/painel', rotulo: 'Dashboard', icone: Gauge, permissoes: ['dashboard.ver'] },
  { href: '/painel/rastreamento', rotulo: 'Rastreamento', icone: Map, permissoes: ['rastreamento.ver'] },
  { href: '/painel/devolucoes', rotulo: 'Devoluções', icone: Undo2, permissoes: ['devolucoes.ver'] },
  { href: '/painel/frota', rotulo: 'Frota', icone: Bike, permissoes: ['motos.ver'] },
  { href: '/painel/locacoes', rotulo: 'Locações', icone: FileClock, permissoes: ['locacoes.ver'] },
  { href: '/painel/reservas', rotulo: 'Reservas', icone: CalendarRange, permissoes: ['reservas.ver'] },
  { href: '/painel/clientes', rotulo: 'Clientes / KYC', icone: Users, permissoes: ['clientes.ver'] },
  { href: '/painel/vistorias', rotulo: 'Vistorias', icone: ClipboardCheck, permissoes: ['vistorias.ver', 'vistorias.realizar'] },
  { href: '/painel/financeiro', rotulo: 'Financeiro', icone: CreditCard, permissoes: ['pagamentos.ver'] },
  { href: '/painel/alertas', rotulo: 'Alertas', icone: AlertTriangle, permissoes: ['alertas.ver'] },
  { href: '/painel/cercas', rotulo: 'Cercas virtuais', icone: Hexagon, permissoes: ['geofences.ver'] },
  { href: '/painel/atendimento', rotulo: 'Atendimento', icone: Headphones, permissoes: ['suporte.atender'] },
  { href: '/painel/manutencao', rotulo: 'Manutenção', icone: Wrench, permissoes: ['manutencoes.ver'] },
  { href: '/painel/sinistros', rotulo: 'Sinistros', icone: ShieldAlert, permissoes: ['sinistros.ver'] },
  { href: '/painel/planos', rotulo: 'Planos', icone: Tags, permissoes: ['planos.gerenciar'] },
  { href: '/painel/pontos', rotulo: 'Pontos / pátios', icone: MapPinned, permissoes: ['pontos.ver'] },
  { href: '/painel/relatorios', rotulo: 'Relatórios', icone: BarChart3, permissoes: ['relatorios.ver'] },
  { href: '/painel/configuracoes', rotulo: 'Configurações', icone: Settings, permissoes: ['configuracoes.ver', 'usuarios.gerenciar', 'contratos.templates', 'auditoria.ver'] },
];

function Navegacao({ aoNavegar }: { aoNavegar?: () => void }) {
  const pathname = usePathname();
  const { usuario, tem, sair } = useAuth();
  return (
    <>
      <nav aria-label="Menu do painel" className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {MENU.filter((m) => tem(...m.permissoes)).map(({ href, rotulo, icone: I }) => {
          const ativo = href === '/painel' ? pathname === href : pathname.startsWith(href);
          return (
            <Link key={href} href={href} onClick={aoNavegar} aria-current={ativo ? 'page' : undefined} className={cn('flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm lg:min-h-0', ativo ? 'bg-brand-blue text-white' : 'text-brand-navy hover:bg-bg')}>
              <I className="h-4 w-4" /> {rotulo}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-border p-4 text-sm">
        <p className="font-medium">{usuario?.nome}</p>
        <p className="text-xs text-muted">{usuario?.role}</p>
        <button onClick={() => void sair()} className="mt-3 flex min-h-11 items-center gap-2 text-xs text-muted hover:text-danger lg:min-h-0"><LogOut className="h-3.5 w-3.5" /> Sair</button>
      </div>
    </>
  );
}

/** Menu fixo à esquerda a partir de 1024px; abaixo disso, barra superior com gaveta. */
export function Sidebar() {
  const [aberto, setAberto] = useState(false);
  const pathname = usePathname();
  useEffect(() => setAberto(false), [pathname]);
  const botaoAbrir = useRef<HTMLButtonElement>(null);
  const gaveta = useRef<HTMLElement>(null);
  const jaAbriu = useRef(false);
  useEffect(() => {
    if (!aberto) {
      // Devolve o foco ao botão que abriu a gaveta.
      if (jaAbriu.current) botaoAbrir.current?.focus();
      return;
    }
    jaAbriu.current = true;
    const focaveis = () => Array.from(gaveta.current?.querySelectorAll<HTMLElement>('a[href], button') ?? []);
    requestAnimationFrame(() => focaveis()[0]?.focus());
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setAberto(false);
      if (e.key !== 'Tab') return;
      // Mantém o foco dentro da gaveta enquanto ela está aberta.
      const lista = focaveis();
      const primeiro = lista[0];
      const ultimo = lista[lista.length - 1];
      if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo?.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro?.focus(); }
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [aberto]);
  return (
    <>
      <aside className="hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-white lg:flex">
        <div className="flex items-center justify-between py-3 pl-5 pr-2"><Image src="/logo-mobloc.png" alt="Mobloc" width={120} height={28} priority /><Sino /></div>
        <Navegacao />
      </aside>

      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-white px-2 lg:hidden">
        <button ref={botaoAbrir} type="button" onClick={() => setAberto(true)} aria-label="Abrir menu" aria-expanded={aberto} aria-controls="menu-painel" className="flex h-11 w-11 items-center justify-center rounded-lg text-brand-navy hover:bg-bg">
          <Menu className="h-5 w-5" />
        </button>
        <Image src="/logo-mobloc.png" alt="Mobloc" width={104} height={24} priority />
        <Sino className="ml-auto" />
      </header>

      <div className={cn('fixed inset-0 z-40 lg:hidden', aberto ? 'pointer-events-auto' : 'pointer-events-none')} aria-hidden={!aberto}>
        <div onClick={() => setAberto(false)} className={cn('absolute inset-0 bg-brand-navy/40 transition-opacity duration-200 motion-reduce:transition-none', aberto ? 'opacity-100 ease-out' : 'opacity-0 ease-in')} />
        <aside ref={gaveta} id="menu-painel" role="dialog" aria-modal="true" aria-label="Menu" className={cn('absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl transition-transform duration-200 motion-reduce:transition-none', aberto ? 'translate-x-0 ease-out' : '-translate-x-full ease-in')}>
          <div className="flex items-center justify-between px-3 py-3">
            <Image src="/logo-mobloc.png" alt="Mobloc" width={120} height={28} />
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar menu" className="flex h-11 w-11 items-center justify-center rounded-lg text-brand-navy hover:bg-bg">
              <X className="h-5 w-5" />
            </button>
          </div>
          {aberto && <Navegacao aoNavegar={() => setAberto(false)} />}
        </aside>
      </div>
    </>
  );
}
