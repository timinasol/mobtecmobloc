import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { JwtPayload, Role } from '@mobloc/shared';
import type { preHandlerAsyncHookHandler } from 'fastify';
import type { Env } from '@/config/env';
import type { TrackerService } from '@/integrations/tracker';

declare module 'fastify' {
  interface FastifyInstance {
    env: Env;
    prisma: PrismaClient;
    redis: Redis;
    tracker: TrackerService;
    authenticate: preHandlerAsyncHookHandler;
    requireRole: (...roles: Role[]) => preHandlerAsyncHookHandler;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}
