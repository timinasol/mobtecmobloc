import type { Prisma } from '@prisma/client';
import type { TenantTx } from '@/lib/prisma';

export interface AuditContext {
  tenantId: string;
  usuarioId: string | null;
  ip?: string | null;
}

export interface AuditEntry {
  acao: string;
  entidade: string;
  entidadeId: string;
  antes?: unknown;
  depois?: unknown;
}

/** Converte objetos (Date, Decimal, BigInt) para JSON puro antes de gravar. */
function toJson(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === 'bigint' ? val.toString() : val))) as Prisma.InputJsonValue;
}

/**
 * Trilha de auditoria de ações sensíveis (bloqueio, alteração de valores,
 * cancelamentos, estornos...). Aceita um `tx` para gravar na mesma transação.
 */
export async function registrarAuditoria(db: TenantTx, ctx: AuditContext, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      tenantId: ctx.tenantId,
      usuarioId: ctx.usuarioId,
      ip: ctx.ip ?? null,
      acao: entry.acao,
      entidade: entry.entidade,
      entidadeId: entry.entidadeId,
      antes: toJson(entry.antes),
      depois: toJson(entry.depois),
    },
  });
}
