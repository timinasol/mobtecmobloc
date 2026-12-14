import type { FastifyInstance } from 'fastify';

/**
 * Tokens de senha (redefinição e primeiro acesso): JWT amarrado a um trecho do hash atual da senha,
 * então deixa de valer assim que a senha muda. Nunca servem de sessão (`proposito` é recusado no `authenticate`).
 */
export const fingerprintSenha = (senhaHash: string) => senhaHash.slice(-12);

interface UsuarioToken {
  id: string;
  tenantId: string;
  role: string;
  nome: string;
  senhaHash: string;
}

export function gerarTokenSenha(app: FastifyInstance, user: UsuarioToken, expiresIn: string): string {
  return app.jwt.sign(
    { sub: user.id, tenantId: user.tenantId, role: user.role, nome: user.nome, proposito: 'reset', fp: fingerprintSenha(user.senhaHash) } as never,
    { expiresIn },
  );
}

export const linkDefinirSenha = (app: FastifyInstance, token: string) => `${app.env.APP_URL}/redefinir-senha?token=${token}`;
