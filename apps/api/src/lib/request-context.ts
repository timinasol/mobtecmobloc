import type { FastifyRequest } from 'fastify';
import { forTenant } from '@/lib/prisma';
import type { AuditContext } from '@/modules/audit/audit.service';

/** Contexto da requisição autenticada: tenant, usuário e cliente Prisma com escopo de tenant. */
export function requestContext(req: FastifyRequest) {
  const { tenantId, sub, role } = req.user;
  const audit: AuditContext = { tenantId, usuarioId: sub, ip: req.ip };
  return { tenantId, userId: sub, role, audit, db: forTenant(req.server.prisma, tenantId) };
}

export type RequestContext = ReturnType<typeof requestContext>;
