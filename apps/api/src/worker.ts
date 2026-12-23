/**
 * Processo dedicado aos jobs (BullMQ). Em produção rode `pnpm worker` separado da API
 * (escala independente). Em dev, JOBS_IN_PROCESS=true roda tudo junto.
 */
import pino from 'pino';
import { loadEnv } from '@/config/env';
import { createPrismaClient } from '@/lib/prisma';
import { EventBus } from '@/lib/events';
import { createTrackerService } from '@/integrations/tracker';
import { createPaymentGateway } from '@/integrations/payment';
import { createSignatureProvider } from '@/integrations/signature';
import { DocumentCipher } from '@/lib/crypto';
import { IntegracoesService } from '@/modules/integracoes/service';
import { IntegracoesRuntime } from '@/modules/integracoes/runtime';
import { NotificationService, logTransports, realTransports, vapidDoEnv } from '@/integrations/notification';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { TarefasAgendadas } from '@/jobs/tarefas';
import { iniciarAgendador } from '@/jobs/scheduler';
import { PagamentoService } from '@/modules/pagamentos/service';
import { MaquininhaService } from '@/modules/maquininha/service';
import { CartaoOnlineService } from '@/modules/pagamentos/cartao-online';
import { createRedis } from '@/lib/redis';
import { publicarEventosNoRedis } from '@/lib/events-redis';

async function main() {
  const env = loadEnv();
  const log = pino({ level: env.LOG_LEVEL, name: 'mobloc-worker' });
  const prisma = createPrismaClient(env.DATABASE_URL);
  const events = new EventBus();
  // O painel escuta a API: o que as rotinas avisam (alertas, pagamentos) vai pelo Redis até ela.
  const pub = createRedis(env.REDIS_URL);
  await pub.connect();
  const desligarPonte = publicarEventosNoRedis(events, pub, (err) => log.warn({ err }, 'Falha ao repassar evento ao painel'));
  const tracker = createTrackerService(env);
  const transports = env.NOTIFICATION_PROVIDER === 'real'
    ? realTransports({ vapid: vapidDoEnv(env), smtpUrl: env.SMTP_URL, smtpFrom: env.SMTP_FROM, whatsappUrl: env.WHATSAPP_API_URL, whatsappToken: env.WHATSAPP_TOKEN, log })
    : logTransports(log);
  const notifier = new NotificationService(prisma, transports, events, log);
  // Integrações por empresa (painel) com fallback no .env — igual à API.
  const integracoes = new IntegracoesRuntime(
    new IntegracoesService(prisma, new DocumentCipher(env.DOCUMENT_ENCRYPTION_KEY), env),
    { tracker, payment: createPaymentGateway(env), signature: createSignatureProvider(env), transports },
    env,
    log,
  );
  notifier.usarTransportesPorEmpresa((tenantId) => integracoes.transports(tenantId));
  const bloqueio = new BloqueioService(prisma, (tenantId) => integracoes.tracker(tenantId), log, { blockMaxSpeedKmh: env.BLOCK_MAX_SPEED_KMH, notifier, events });
  const pagamentos = new PagamentoService({ prisma, gateway: (tenantId) => integracoes.pagamento(tenantId), notifier, events, bloqueio, log });
  const maquininha = new MaquininhaService({ prisma, maquininha: (tenantId) => integracoes.maquininha(tenantId), pagamentos, log });
  const cartaoOnline = new CartaoOnlineService({ prisma, cartaoOnline: (tenantId) => integracoes.cartaoOnline(tenantId), pagamentos, log });
  const agendador = await iniciarAgendador(env.REDIS_URL, new TarefasAgendadas({ prisma, notifier, bloqueio, events, log, maquininha, cartaoOnline }), log);
  log.info('Worker de tarefas iniciado');
  const sair = async () => {
    await agendador.fechar();
    desligarPonte();
    pub.disconnect();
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
