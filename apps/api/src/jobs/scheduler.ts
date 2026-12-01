import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import type { FastifyBaseLogger } from 'fastify';
import type { TarefasAgendadas } from './tarefas';

/** Agenda (cron) de cada tarefa. */
export const AGENDA = {
  'cobranca:regua': '*/15 * * * *',
  'locacoes:vencimentos': '*/10 * * * *',
  'bloqueios:reprocessar': '*/2 * * * *',
  'reservas:expirar': '*/5 * * * *',
  'rastreadores:offline': '*/10 * * * *',
  'chamados:sla': '*/15 * * * *',
} as const;
export type NomeTarefa = keyof typeof AGENDA;

const FILA = 'mobloc-tarefas';

function conexao(redisUrl: string): ConnectionOptions {
  const u = new URL(redisUrl);
  return { host: u.hostname, port: Number(u.port || 6379), password: u.password || undefined, username: u.username || undefined, maxRetriesPerRequest: null };
}

/**
 * Registra as tarefas repetitivas no BullMQ e sobe o worker.
 * Lock/retry/backoff ficam a cargo do BullMQ; as tarefas são idempotentes.
 */
export async function iniciarAgendador(redisUrl: string, tarefas: TarefasAgendadas, log: FastifyBaseLogger) {
  const connection = conexao(redisUrl);
  const queue = new Queue(FILA, { connection, defaultJobOptions: { removeOnComplete: 200, removeOnFail: 500, attempts: 3, backoff: { type: 'exponential', delay: 10_000 } } });
  for (const [nome, cron] of Object.entries(AGENDA)) {
    await queue.upsertJobScheduler(nome, { pattern: cron }, { name: nome });
  }
  const executores: Record<NomeTarefa, () => Promise<unknown>> = {
    'cobranca:regua': () => tarefas.reguaCobranca(),
    'locacoes:vencimentos': () => tarefas.atualizarVencimentos(),
    'bloqueios:reprocessar': () => tarefas.reprocessarBloqueiosAgendados(),
    'reservas:expirar': () => tarefas.expirarReservas(),
    'rastreadores:offline': () => tarefas.verificarRastreadoresOffline(),
    'chamados:sla': () => tarefas.verificarSlaChamados(),
  };
  const worker = new Worker(
    FILA,
    async (job) => {
      const exec = executores[job.name as NomeTarefa];
      if (!exec) throw new Error(`Tarefa desconhecida: ${job.name}`);
      const r = await exec();
      log.info({ tarefa: job.name, resultado: r }, 'Tarefa executada');
      return r;
    },
    { connection, concurrency: 1 },
  );
  worker.on('failed', (job, err) => log.error({ err, tarefa: job?.name }, 'Tarefa falhou'));
  return {
    queue,
    worker,
    /** Dispara uma tarefa agora (painel → Configurações → executar). */
    executarAgora: (nome: NomeTarefa) => queue.add(nome, {}, { jobId: `${nome}:manual:${Date.now()}` }),
    async fechar() {
      await worker.close();
      await queue.close();
    },
  };
}
