import type { PrismaClient } from '@prisma/client';

/**
 * Login acontece antes de conhecermos o tenant, por isso usa o cliente raiz
 * (sem escopo). É o único repository com essa exceção.
 */
export class AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findUsersByLogin(login: { email?: string; cpf?: string }, tenantId?: string) {
    return this.prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(tenantId ? { tenantId } : {}),
        ...(login.email ? { email: login.email } : { cpf: login.cpf }),
      },
      take: 5,
    });
  }
}
