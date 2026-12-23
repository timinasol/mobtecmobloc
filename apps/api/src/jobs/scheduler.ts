import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import type { FastifyBaseLogger } from 'fastify';
import type { TarefasAgendadas } from './tarefas';

/** Agenda (cron) de cada tarefa. */
export const AGENDA = {
  'cobranca:regua': '*/15 * * * *',
  // Aviso antes do fim, vencimento, bloqueio e desbloqueio por vencimento
  'locacoes:vencimentos': '* * * * *',
  'bloqueios:reprocessar': '*/2 * * * *',
  'reservas:expirar': '* * * * *',
  'rastreadores:offline': '*/10 * * * *',
  'chamados:sla': '*/15 * * * *',
  'maquininha:sincronizar': '* * * * *',
  'cartoes:sincronizar': '* * * * *',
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
export async function iniciarAgendador(
  redisUrl: string,
  tarefas: TarefasAgendadas,
  log: FastifyBaseLogger,
  opts: { timeoutConexaoMs?: number } = {},
) {
  const connection = conexao(redisUrl);
  const queue = new Queue(FILA, { connection, defaultJobOptions: { removeOnComplete: 200, removeOnFail: 500, attempts: 3, backoff: { type: 'exponential', delay: 10_000 } } });
  // Com maxRetriesPerRequest=null o BullMQ espera o Redis para sempre; sem esse limite,
  // um Redis fora do ar travaria a inicialização sem nenhuma mensagem.
  queue.on('error', () => undefined);
  const timeoutMs = opts.timeoutConexaoMs ?? 5_000;
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      queue.waitUntilReady(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Redis indisponível em ${redisUrl} (sem resposta em ${timeoutMs} ms)`)), timeoutMs);
      }),
    ]);
  } catch (err) {
    // Não aguarda: com o Redis fora, o fechamento também ficaria pendurado.
    void queue.disconnect().catch(() => undefined);
    throw err;
  } finally {
    clearTimeout(timer);
  }
  for (const [nome, cron] of Object.entries(AGENDA)) {
    await queue.upsertJobScheduler(nome, { pattern: cron }, { name: nome });
  }
  const executores: Record<NomeTarefa, () => Promise<unknown>> = {
    'cobranca:regua': () => tarefas.reguaCobranca(),
    'locacoes:vencimentos': () => tarefas.segurancaLocacoes(),
    'bloqueios:reprocessar': () => tarefas.reprocessarBloqueiosAgendados(),
    'reservas:expirar': () => tarefas.expirarReservas(),
    'rastreadores:offline': () => tarefas.verificarRastreadoresOffline(),
    'chamados:sla': () => tarefas.verificarSlaChamados(),
    'maquininha:sincronizar': () => tarefas.sincronizarMaquininhas(),
    'cartoes:sincronizar': () => tarefas.sincronizarCartoesOnline(),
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
