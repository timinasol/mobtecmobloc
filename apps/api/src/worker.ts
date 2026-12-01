/**
 * Processo dedicado aos jobs (BullMQ). Em produção rode `pnpm worker` separado da API
 * (escala independente). Em dev, JOBS_IN_PROCESS=true roda tudo junto.
 */
import pino from 'pino';
import { loadEnv } from '@/config/env';
import { createPrismaClient } from '@/lib/prisma';
import { EventBus } from '@/lib/events';
import { createTrackerService } from '@/integrations/tracker';
import { NotificationService, logTransports, realTransports } from '@/integrations/notification';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { TarefasAgendadas } from '@/jobs/tarefas';
import { iniciarAgendador } from '@/jobs/scheduler';

async function main() {
  const env = loadEnv();
  const log = pino({ level: env.LOG_LEVEL, name: 'mobloc-worker' });
  const prisma = createPrismaClient(env.DATABASE_URL);
  const events = new EventBus();
  const tracker = createTrackerService(env);
  const transports = env.NOTIFICATION_PROVIDER === 'real'
    ? realTransports({ expoAccessToken: env.EXPO_ACCESS_TOKEN, smtpUrl: env.SMTP_URL, whatsappUrl: env.WHATSAPP_API_URL, whatsappToken: env.WHATSAPP_TOKEN, log })
    : logTransports(log);
  const notifier = new NotificationService(prisma, transports, events, log);
  const bloqueio = new BloqueioService(prisma, tracker, log, { blockMaxSpeedKmh: env.BLOCK_MAX_SPEED_KMH, notifier, events });
  const agendador = await iniciarAgendador(env.REDIS_URL, new TarefasAgendadas({ prisma, notifier, bloqueio, events, log }), log);
  log.info('Worker de tarefas iniciado');
  const sair = async () => {
    await agendador.fechar();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void sair());
  process.on('SIGTERM', () => void sair());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
