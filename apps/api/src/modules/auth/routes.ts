import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponseSchema, loginBodySchema, loginResponseSchema } from '@mobloc/shared';
import { AuthRepository } from './repository';
import { AuthService } from './service';

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = new AuthService(new AuthRepository(app.prisma), (p) => app.jwt.sign(p));

  app.post(
    '/login',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['Auth'],
        summary: 'Login por e-mail ou CPF + senha',
        body: loginBodySchema,
        response: { 200: loginResponseSchema, 400: errorResponseSchema, 401: errorResponseSchema },
      },
    },
    async (req) => service.login(req.body),
  );
};
