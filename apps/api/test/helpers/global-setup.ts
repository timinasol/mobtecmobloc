import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

/**
 * Aplica as migrations no banco de teste uma vez antes da suíte.
 * Requer o Postgres/PostGIS do docker-compose (banco `mobloc_test`, criado em docker/postgres/init.sql).
 * Só roda se houver testes de integração selecionados (ex.: `pnpm test:unit` não precisa de banco).
 */
export default function setup({ provide: _provide, config }: { provide: unknown; config: { include?: string[] } }) {
  void config;
  if (process.env.SKIP_DB_SETUP === 'true' || process.argv.some((a) => a.includes('test/unit'))) return;
  const url = process.env.DATABASE_URL_TEST ?? 'postgresql://mobloc:mobloc@localhost:5432/mobloc_test?schema=public';
  const cwd = fileURLToPath(new URL('../..', import.meta.url));
  try {
    execSync('npx prisma migrate deploy', { cwd, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  } catch (err) {
    const out = (err as { stderr?: Buffer; stdout?: Buffer }).stderr?.toString() ?? String(err);
    throw new Error(
      `Não foi possível preparar o banco de teste (${url}).\n` +
        'Suba a infraestrutura com `docker compose up -d` e rode novamente.\n\n' +
        out,
    );
  }
}
