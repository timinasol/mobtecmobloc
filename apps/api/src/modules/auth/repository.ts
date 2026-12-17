import type { PrismaClient, TipoAtividade } from '@prisma/client';

export interface ContextoAcesso {
  ip?: string;
  dispositivo?: string;
}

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

  /** Log de acesso (login, senha errada, logout, tela). Falha aqui nunca derruba o login. */
  async registrarAtividade(user: { id: string; tenantId: string }, tipo: TipoAtividade, ctx: ContextoAcesso, descricao?: string) {
    await this.prisma.atividadeUsuario
      .create({ data: { tenantId: user.tenantId, usuarioId: user.id, tipo, descricao: descricao?.slice(0, 200), ip: ctx.ip, dispositivo: ctx.dispositivo?.slice(0, 300) } })
      .catch(() => undefined);
  }
}
