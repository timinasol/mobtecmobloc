'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Role } from '@mobloc/shared';
import {
  AlertTriangle, BarChart3, Bike, ClipboardCheck, CreditCard, FileClock, Gauge, Headphones, LogOut, Map, MapPinned, Settings, ShieldAlert, Tags, Users, Wrench, CalendarRange, Hexagon,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';

const TODOS: Role[] = ['ADMIN', 'FINANCEIRO', 'OPERACAO', 'ATENDIMENTO', 'VISTORIADOR'];
export const MENU: Array<{ href: string; rotulo: string; icone: typeof Gauge; roles: Role[] }> = [
  { href: '/painel', rotulo: 'Dashboard', icone: Gauge, roles: TODOS },
  { href: '/painel/rastreamento', rotulo: 'Rastreamento', icone: Map, roles: ['ADMIN', 'OPERACAO', 'ATENDIMENTO', 'FINANCEIRO'] },
  { href: '/painel/frota', rotulo: 'Frota', icone: Bike, roles: TODOS },
  { href: '/painel/locacoes', rotulo: 'Locações', icone: FileClock, roles: ['ADMIN', 'OPERACAO', 'ATENDIMENTO', 'FINANCEIRO'] },
  { href: '/painel/reservas', rotulo: 'Reservas', icone: CalendarRange, roles: ['ADMIN', 'OPERACAO', 'ATENDIMENTO'] },
  { href: '/painel/clientes', rotulo: 'Clientes / KYC', icone: Users, roles: ['ADMIN', 'ATENDIMENTO', 'FINANCEIRO', 'OPERACAO'] },
  { href: '/painel/vistorias', rotulo: 'Vistorias', icone: ClipboardCheck, roles: ['ADMIN', 'OPERACAO', 'VISTORIADOR', 'ATENDIMENTO', 'FINANCEIRO'] },
  { href: '/painel/financeiro', rotulo: 'Financeiro', icone: CreditCard, roles: ['ADMIN', 'FINANCEIRO', 'OPERACAO', 'ATENDIMENTO'] },
  { href: '/painel/alertas', rotulo: 'Alertas', icone: AlertTriangle, roles: TODOS },
  { href: '/painel/cercas', rotulo: 'Cercas virtuais', icone: Hexagon, roles: ['ADMIN', 'OPERACAO'] },
  { href: '/painel/atendimento', rotulo: 'Atendimento', icone: Headphones, roles: ['ADMIN', 'ATENDIMENTO', 'OPERACAO'] },
  { href: '/painel/manutencao', rotulo: 'Manutenção', icone: Wrench, roles: ['ADMIN', 'OPERACAO', 'FINANCEIRO'] },
  { href: '/painel/sinistros', rotulo: 'Sinistros', icone: ShieldAlert, roles: ['ADMIN', 'OPERACAO', 'ATENDIMENTO', 'FINANCEIRO'] },
  { href: '/painel/planos', rotulo: 'Planos', icone: Tags, roles: ['ADMIN', 'FINANCEIRO'] },
  { href: '/painel/pontos', rotulo: 'Pontos / pátios', icone: MapPinned, roles: ['ADMIN', 'OPERACAO'] },
  { href: '/painel/relatorios', rotulo: 'Relatórios', icone: BarChart3, roles: ['ADMIN', 'FINANCEIRO', 'OPERACAO'] },
  { href: '/painel/configuracoes', rotulo: 'Configurações', icone: Settings, roles: ['ADMIN'] },
];

export function Sidebar() {
  const pathname = usePathname();
  const { usuario, pode, sair } = useAuth();
  return (
    <aside className="flex h-screen w-60 shrink-0 flex-col border-r border-border bg-white">
      <div className="px-5 py-5"><Image src="/logo-mobloc.png" alt="Mobloc" width={120} height={28} priority /></div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {MENU.filter((m) => pode(...m.roles)).map(({ href, rotulo, icone: I }) => {
          const ativo = href === '/painel' ? pathname === href : pathname.startsWith(href);
          return (
            <Link key={href} href={href} className={cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm', ativo ? 'bg-brand-blue text-white' : 'text-brand-navy hover:bg-bg')}>
              <I className="h-4 w-4" /> {rotulo}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-border p-4 text-sm">
        <p className="font-medium">{usuario?.nome}</p>
        <p className="text-xs text-muted">{usuario?.role}</p>
        <button onClick={sair} className="mt-3 flex items-center gap-2 text-xs text-muted hover:text-danger"><LogOut className="h-3.5 w-3.5" /> Sair</button>
      </div>
    </aside>
  );
}
