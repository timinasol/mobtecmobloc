import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { JwtPayload, Permissao, Role } from '@mobloc/shared';
import type { preHandlerAsyncHookHandler } from 'fastify';
import type { Server as IoServer } from 'socket.io';
import type { Env } from '@/config/env';
import type { TrackerService } from '@/integrations/tracker';
import type { PaymentGateway } from '@/integrations/payment';
import type { StorageService } from '@/integrations/storage';
import type { SignatureProvider } from '@/integrations/signature';
import type { NotificationService } from '@/integrations/notification';
import type { EventBus } from '@/lib/events';
import type { DocumentCipher } from '@/lib/crypto';
import type { PermissoesService } from '@/modules/permissoes/service';
import type { IntegracoesRuntime } from '@/modules/integracoes/runtime';

declare module 'fastify' {
  interface FastifyInstance {
    env: Env;
    prisma: PrismaClient;
    redis: Redis;
    tracker: TrackerService;
    payment: PaymentGateway;
    storage: StorageService;
    /** `null` = assinatura interna no app. */
    signature: SignatureProvider | null;
    notifier: NotificationService;
    events: EventBus;
    cipher: DocumentCipher;
    io?: IoServer;
    authenticate: preHandlerAsyncHookHandler;
    requireRole: (...roles: Role[]) => preHandlerAsyncHookHandler;
    requirePermission: (permissao: Permissao | Permissao[], opts?: { cliente?: boolean }) => preHandlerAsyncHookHandler;
    permissoes: PermissoesService;
    /** Adaptadores por empresa (painel) com fallback no .env. */
    integracoes: IntegracoesRuntime;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}
