import fp from 'fastify-plugin';
import jwt from '@fastify/jwt';
import { Role } from '@mobloc/shared';
import type { FastifyRequest } from 'fastify';
import { ForbiddenError, UnauthorizedError } from '@/lib/errors';

/**
 * JWT + RBAC.
 * - `app.authenticate`: exige token válido.
 * - `app.requireRole(...roles)`: exige token e um dos perfis (SUPER_ADMIN sempre passa).
 */
export default fp(
  async (app) => {
    await app.register(jwt, {
      secret: app.env.JWT_SECRET,
      sign: { expiresIn: app.env.JWT_EXPIRES_IN },
    });

    const authenticate = async (req: FastifyRequest) => {
      try {
        await req.jwtVerify();
      } catch {
        throw new UnauthorizedError('Token ausente, inválido ou expirado');
      }
    };

    app.decorate('authenticate', authenticate);
    app.decorate('requireRole', (...roles: Role[]) => async (req: FastifyRequest) => {
      await authenticate(req);
      const role = req.user.role;
      if (role !== Role.SUPER_ADMIN && !roles.includes(role)) {
        throw new ForbiddenError(`Perfil ${role} não tem acesso a esta ação`);
      }
    });
  },
  { name: 'auth', dependencies: ['context'] },
);
