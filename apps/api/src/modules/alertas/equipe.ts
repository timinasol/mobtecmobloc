import type { PrismaClient, SeveridadeAlerta, TipoAlerta } from '@prisma/client';
import type { NotificationService } from '@/integrations/notification/notification.service';
import type { EventBus } from '@/lib/events';
import type { TenantPrisma } from '@/lib/prisma';

export interface AvisoEquipe {
  tenantId: string;
  tipo: TipoAlerta;
  severidade?: SeveridadeAlerta;
  motoId?: string | null;
  mensagem: string;
  dados?: Record<string, unknown>;
  /** Push/notificação para estes perfis da equipe (além do alerta no painel). */
  perfis?: string[];
  titulo: string;
  chaveDedupe?: string;
}

/**
 * Alerta no painel (sino + lista de alertas, em tempo real) e notificação para a equipe.
 * Use depois que a transação do negócio foi gravada: alerta de algo que voltou atrás confunde a equipe.
 */
export async function avisarEquipe(db: TenantPrisma | PrismaClient, deps: { events: EventBus; notifier: NotificationService }, a: AvisoEquipe) {
  const severidade = a.severidade ?? 'ATENCAO';
  const alerta = await db.alerta.create({
    data: { tenantId: a.tenantId, motoId: a.motoId ?? null, tipo: a.tipo, severidade, mensagem: a.mensagem, dados: (a.dados ?? {}) as never },
  });
  deps.events.emit('alerta.criado', { tenantId: a.tenantId, alertaId: alerta.id, tipo: alerta.tipo, motoId: alerta.motoId, mensagem: a.mensagem, severidade });
  if (a.perfis?.length) {
    await deps.notifier
      .notificarEquipe(a.tenantId, a.perfis, { tipo: a.tipo, titulo: a.titulo, corpo: a.mensagem, dados: { alertaId: alerta.id, ...(a.dados ?? {}) }, chaveDedupe: a.chaveDedupe })
      .catch(() => undefined);
  }
  return alerta;
}
