import fp from 'fastify-plugin';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { Env } from '@/config/env';
import type { TrackerService } from '@/integrations/tracker';
import type { PaymentGateway } from '@/integrations/payment';
import type { StorageService } from '@/integrations/storage';
import type { SignatureProvider } from '@/integrations/signature';
import { NotificationService, logTransports, realTransports, type NotificationTransports } from '@/integrations/notification';
import { EventBus } from '@/lib/events';
import { DocumentCipher } from '@/lib/crypto';

export interface ContextOptions {
  env: Env;
  prisma: PrismaClient;
  redis: Redis;
  tracker: TrackerService;
  payment: PaymentGateway;
  storage: StorageService;
  signature: SignatureProvider | null;
  events?: EventBus;
  notificationTransports?: NotificationTransports;
}

/** Disponibiliza dependências (env, prisma, redis, tracker, payment, storage, notifier, events) como decorators. */
export default fp<ContextOptions>(
  async (app, opts) => {
    const events = opts.events ?? new EventBus();
    const transports =
      opts.notificationTransports ??
      (opts.env.NOTIFICATION_PROVIDER === 'real'
        ? realTransports({
            expoAccessToken: opts.env.EXPO_ACCESS_TOKEN,
            smtpUrl: opts.env.SMTP_URL,
            whatsappUrl: opts.env.WHATSAPP_API_URL,
            whatsappToken: opts.env.WHATSAPP_TOKEN,
            log: app.log,
          })
        : logTransports(app.log));
    app.decorate('env', opts.env);
    app.decorate('prisma', opts.prisma);
    app.decorate('redis', opts.redis);
    app.decorate('tracker', opts.tracker);
    app.decorate('payment', opts.payment);
    app.decorate('storage', opts.storage);
    app.decorate('signature', opts.signature);
    app.decorate('events', events);
    app.decorate('cipher', new DocumentCipher(opts.env.DOCUMENT_ENCRYPTION_KEY));
    app.decorate('notifier', new NotificationService(opts.prisma, transports, events, app.log));
  },
  { name: 'context' },
);
