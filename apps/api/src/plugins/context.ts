import fp from 'fastify-plugin';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { Env } from '@/config/env';
import type { TrackerService } from '@/integrations/tracker';

export interface ContextOptions {
  env: Env;
  prisma: PrismaClient;
  redis: Redis;
  tracker: TrackerService;
}

/** Disponibiliza env, prisma, redis e tracker (`app.tracker`) como decorators. */
export default fp<ContextOptions>(
  async (app, opts) => {
    app.decorate('env', opts.env);
    app.decorate('prisma', opts.prisma);
    app.decorate('redis', opts.redis);
    app.decorate('tracker', opts.tracker);
  },
  { name: 'context' },
);
