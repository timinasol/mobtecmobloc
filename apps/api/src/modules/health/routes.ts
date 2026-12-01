import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

const check = z.object({ status: z.enum(['up', 'down']), latenciaMs: z.number().optional(), erro: z.string().optional() });

async function medir(fn: () => Promise<unknown>, timeoutMs = 2000): Promise<z.infer<typeof check>> {
  const inicio = Date.now();
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error(`timeout ${timeoutMs}ms`)), timeoutMs)),
    ]);
    return { status: 'up', latenciaMs: Date.now() - inicio };
  } catch (err) {
    return { status: 'down', erro: err instanceof Error ? err.message : String(err) };
  }
}

export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/health',
    {
      config: { rateLimit: false },
      schema: {
        tags: ['Saúde'],
        summary: 'Saúde da API, banco, Redis e storage',
        response: {
          200: z.object({ status: z.enum(['ok', 'degraded', 'down']), uptimeS: z.number(), checks: z.object({ api: check, database: check, redis: check, storage: check }) }),
          503: z.object({ status: z.enum(['ok', 'degraded', 'down']), uptimeS: z.number(), checks: z.object({ api: check, database: check, redis: check, storage: check }) }),
        },
      },
    },
    async (_req, reply) => {
      const [database, redis, storage] = await Promise.all([
        medir(() => app.prisma.$queryRaw`SELECT 1`),
        medir(async () => {
          if (app.redis.status === 'wait' || app.redis.status === 'end') await app.redis.connect();
          return app.redis.ping();
        }),
        medir(() => app.storage.ping()),
      ]);
      const status = database.status === 'down' ? 'down' : redis.status === 'down' || storage.status === 'down' ? 'degraded' : 'ok';
      return reply
        .status(status === 'down' ? 503 : 200)
        .send({ status, uptimeS: Math.round(process.uptime()), checks: { api: { status: 'up' }, database, redis, storage } });
    },
  );
};
