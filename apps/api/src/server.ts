import { criarCartaoOnlineService } from '@/modules/pagamentos/routes';
import { loadEnv } from '@/config/env';
import { buildApp } from '@/app';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { TarefasAgendadas } from '@/jobs/tarefas';
import { iniciarAgendador } from '@/jobs/scheduler';
import { criarMaquininhaService } from '@/modules/maquininha/routes';
import { createRedis } from '@/lib/redis';
import { receberEventosDoRedis } from '@/lib/events-redis';

async function main() {
  const env = loadEnv();
  const app = await buildApp({ env });
  let fecharJobs: (() => Promise<void>) | null = null;
  let fecharPonte: (() => Promise<void>) | null = null;

  const shutdown = async (signal: string) => {
    app.log.info(`${signal} recebido, encerrando...`);
    await fecharJobs?.();
    await fecharPonte?.();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: env.HOST, port: env.PORT });
  app.log.info(`📘 Swagger em http://localhost:${env.PORT}/docs  •  rastreador: ${app.tracker.provider}  •  pagamentos: ${app.payment.provider} (padrão; cada empresa pode configurar o seu em Integrações)`);

  // Alertas e pagamentos das rotinas (processo worker) chegam ao painel pelo Redis.
  if (!env.JOBS_IN_PROCESS) {
    try {
      const sub = createRedis(env.REDIS_URL);
      await sub.connect();
      fecharPonte = await receberEventosDoRedis(app.events, sub, (err) => app.log.warn({ err }, 'Evento do worker ilegível'));
      app.log.info('Recebendo eventos das rotinas (worker) pelo Redis');
    } catch (err) {
      app.log.error({ err }, 'Sem ponte de eventos com o worker (Redis indisponível?): alertas das rotinas não chegam em tempo real');
    }
  }

  // Jobs só depois de a API estar no ar: Redis fora não pode impedir a API de subir.
  if (env.JOBS_IN_PROCESS) {
    const bloqueio = new BloqueioService(app.prisma, (tenantId) => app.integracoes.tracker(tenantId), app.log, { blockMaxSpeedKmh: env.BLOCK_MAX_SPEED_KMH, notifier: app.notifier, events: app.events });
    const tarefas = new TarefasAgendadas({ prisma: app.prisma, notifier: app.notifier, bloqueio, events: app.events, log: app.log, maquininha: criarMaquininhaService(app), cartaoOnline: criarCartaoOnlineService(app) });
    try {
      const ag = await iniciarAgendador(env.REDIS_URL, tarefas, app.log);
      fecharJobs = ag.fechar;
      app.log.info('Jobs (BullMQ) rodando no processo da API');
    } catch (err) {
      app.log.error({ err }, 'Não foi possível iniciar os jobs (Redis indisponível?) — API segue sem eles');
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
