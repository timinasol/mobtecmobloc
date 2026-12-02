import type { PrismaClient } from '@prisma/client';
import { lerMatrizPermissoes, permissoesDoPerfil, type MatrizPermissoes, type Permissao, type Role } from '@mobloc/shared';

const TTL_MS = 30_000;

/**
 * Lê a matriz de permissões da empresa com cache curto em memória.
 * Quem altera a matriz chama `invalidar` (efeito imediato nesta instância; nas demais, em até 30 s).
 */
export class PermissoesService {
  private readonly cache = new Map<string, { matriz: MatrizPermissoes; expira: number }>();

  constructor(private readonly prisma: PrismaClient) {}

  async matriz(tenantId: string): Promise<MatrizPermissoes> {
    const c = this.cache.get(tenantId);
    if (c && c.expira > Date.now()) return c.matriz;
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { permissoes: true } });
    const matriz = lerMatrizPermissoes(t?.permissoes);
    this.cache.set(tenantId, { matriz, expira: Date.now() + TTL_MS });
    return matriz;
  }

  async doPerfil(tenantId: string, role: Role): Promise<Permissao[]> {
    return permissoesDoPerfil(role, await this.matriz(tenantId));
  }

  invalidar(tenantId: string) {
    this.cache.delete(tenantId);
  }
}
