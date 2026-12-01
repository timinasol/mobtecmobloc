import { loadEnv } from '@/config/env';
import { buildApp } from '@/app';

async function main() {
  const env = loadEnv();
  const app = await buildApp({ env });

  const shutdown = async (signal: string) => {
    app.log.info(`${signal} recebido, encerrando...`);
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: env.HOST, port: env.PORT });
  app.log.info(`📘 Swagger em http://localhost:${env.PORT}/docs  •  rastreador: ${app.tracker.provider}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
