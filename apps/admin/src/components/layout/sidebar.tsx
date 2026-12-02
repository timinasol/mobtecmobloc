'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Permissao } from '@mobloc/shared';
import {
  AlertTriangle, BarChart3, Bike, ClipboardCheck, CreditCard, FileClock, Gauge, Headphones, LogOut, Map, MapPinned, Settings, ShieldAlert, Tags, Users, Wrench, CalendarRange, Hexagon,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';

export const MENU: Array<{ href: string; rotulo: string; icone: typeof Gauge; permissoes: Permissao[] }> = [
  { href: '/painel', rotulo: 'Dashboard', icone: Gauge, permissoes: ['dashboard.ver'] },
  { href: '/painel/rastreamento', rotulo: 'Rastreamento', icone: Map, permissoes: ['rastreamento.ver'] },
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

export function Sidebar() {
  const pathname = usePathname();
  const { usuario, tem, sair } = useAuth();
  return (
    <aside className="flex h-screen w-60 shrink-0 flex-col border-r border-border bg-white">
      <div className="px-5 py-5"><Image src="/logo-mobloc.png" alt="Mobloc" width={120} height={28} priority /></div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {MENU.filter((m) => tem(...m.permissoes)).map(({ href, rotulo, icone: I }) => {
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
