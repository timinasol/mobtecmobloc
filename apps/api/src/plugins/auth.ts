import fp from 'fastify-plugin';
import jwt from '@fastify/jwt';
import { CATALOGO_PERMISSOES, Role, type Permissao } from '@mobloc/shared';
import type { FastifyRequest } from 'fastify';
import { ForbiddenError, UnauthorizedError } from '@/lib/errors';
import { PermissoesService } from '@/modules/permissoes/service';

const ROTULO = new Map<string, string>(CATALOGO_PERMISSOES.map((p) => [p.chave, p.rotulo]));

/**
 * JWT + RBAC.
 * - `app.authenticate`: exige token válido.
 * - `app.requireRole(...roles)`: exige um dos perfis (SUPER_ADMIN sempre passa). Usado no app do cliente
 *   e no que não é configurável (ex.: editar a própria matriz de permissões).
 * - `app.requirePermission(p | [p1, p2], { cliente })`: equipe interna, conforme a matriz da empresa
 *   (basta ter uma das permissões). ADMIN/SUPER_ADMIN sempre passam; CLIENTE só se `cliente: true`
 *   (a rota então restringe aos dados dele).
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
      // Token de redefinição/primeiro acesso só serve para definir a senha, nunca como sessão.
      if ((req.user as { proposito?: string }).proposito) throw new UnauthorizedError('Token ausente, inválido ou expirado');
    };

    const permissoes = new PermissoesService(app.prisma);
    app.decorate('permissoes', permissoes);
    app.decorate('authenticate', authenticate);
    app.decorate('requireRole', (...roles: Role[]) => async (req: FastifyRequest) => {
      await authenticate(req);
      const role = req.user.role;
      if (role !== Role.SUPER_ADMIN && !roles.includes(role)) {
        throw new ForbiddenError(`Perfil ${role} não tem acesso a esta ação`);
      }
    });
    app.decorate('requirePermission', (exigidas: Permissao | Permissao[], opts: { cliente?: boolean } = {}) => {
      const lista = Array.isArray(exigidas) ? exigidas : [exigidas];
      return async (req: FastifyRequest) => {
        await authenticate(req);
        const { role, tenantId } = req.user;
        if (role === Role.SUPER_ADMIN || role === Role.ADMIN) return;
        if (role === Role.CLIENTE) {
          if (opts.cliente) return;
          throw new ForbiddenError('Esta ação é exclusiva da equipe', 'SEM_PERMISSAO');
        }
        const doPerfil = await permissoes.doPerfil(tenantId, role);
        if (!lista.some((p) => doPerfil.includes(p))) {
          throw new ForbiddenError(`Seu perfil não tem a permissão "${ROTULO.get(lista[0]!) ?? lista[0]}"`, 'SEM_PERMISSAO');
        }
      };
    });
  },
  { name: 'auth', dependencies: ['context'] },
);
