import bcrypt from 'bcryptjs';
import type { JwtPayload, LoginBody, Role } from '@mobloc/shared';
import { UnauthorizedError, ValidationError } from '@/lib/errors';
import type { AuthRepository } from './repository';

export function normalizarCpf(cpf: string): string {
  return cpf.replace(/\D/g, '');
}

export const hashSenha = (senha: string) => bcrypt.hash(senha, 10);

// Hash fixo usado quando o usuário não existe, para o tempo de resposta não revelar se o login existe.
const HASH_FALSO = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8.vY3uC9cG8eF1oQyQdQ6a7m0Z5bWm';

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly sign: (payload: JwtPayload) => string,
  ) {}

  async login(input: LoginBody) {
    const login = input.login.trim();
    const filtro = login.includes('@') ? { email: login.toLowerCase() } : { cpf: normalizarCpf(login) };
    const users = await this.repo.findUsersByLogin(filtro, input.tenantId);

    if (users.length > 1) {
      throw new ValidationError('Login associado a mais de uma empresa: informe tenantId', undefined, 'TENANT_REQUIRED');
    }
    const user = users[0];
    const ok = await bcrypt.compare(input.senha, user?.senhaHash ?? HASH_FALSO);
    if (!user || !ok) throw new UnauthorizedError('Login ou senha inválidos', 'INVALID_CREDENTIALS');
    if (!user.ativo) throw new UnauthorizedError('Usuário inativo', 'USER_INACTIVE');

    const payload: JwtPayload = { sub: user.id, tenantId: user.tenantId, role: user.role as Role, nome: user.nome };
    return {
      token: this.sign(payload),
      user: { id: user.id, nome: user.nome, email: user.email, role: user.role as Role, tenantId: user.tenantId },
    };
  }
}
