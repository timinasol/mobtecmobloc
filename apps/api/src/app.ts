import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Env } from '@/config/env';
import { createPrismaClient } from '@/lib/prisma';
import { createRedis } from '@/lib/redis';
import { createTrackerService, type TrackerService } from '@/integrations/tracker';
import contextPlugin from '@/plugins/context';
import errorHandlerPlugin from '@/plugins/error-handler';
import authPlugin from '@/plugins/auth';
import swaggerPlugin from '@/plugins/swagger';
import { authRoutes } from '@/modules/auth/routes';
import { motoRoutes } from '@/modules/motos/routes';
import { locacaoRoutes } from '@/modules/locacoes/routes';
import { webhookRoutes } from '@/modules/webhooks/routes';
import { healthRoutes } from '@/modules/health/routes';

export interface BuildAppOptions {
  env: Env;
  prisma?: PrismaClient;
  redis?: Redis;
  tracker?: TrackerService;
  logger?: boolean;
}

export async function buildApp(opts: BuildAppOptions): Promise<FastifyInstance> {
  const { env } = opts;
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: ['req.headers.authorization', 'req.headers["x-tracker-secret"]', 'req.query.token'],
            ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss' } } } : {}),
          },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const prisma = opts.prisma ?? createPrismaClient(env.DATABASE_URL);
  const redis = opts.redis ?? createRedis(env.REDIS_URL);
  const tracker = opts.tracker ?? createTrackerService(env);

  await app.register(contextPlugin, { env, prisma, redis, tracker });
  await app.register(errorHandlerPlugin);
  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  });
  if (!env.RATE_LIMIT_DISABLED) {
    await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  }
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024 } });
  await app.register(swaggerPlugin);
  await app.register(authPlugin);

  await app.register(healthRoutes);
  await app.register(
    async (v1) => {
      await v1.register(authRoutes, { prefix: '/auth' });
      await v1.register(motoRoutes, { prefix: '/motos' });
      await v1.register(locacaoRoutes, { prefix: '/locacoes' });
      await v1.register(webhookRoutes, { prefix: '/webhooks' });
    },
    { prefix: '/api/v1' },
  );

  app.addHook('onClose', async () => {
    if (!opts.prisma) await prisma.$disconnect();
    if (!opts.redis && redis.status !== 'end') redis.disconnect();
  });

  return app;
}
