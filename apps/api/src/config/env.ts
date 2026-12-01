import 'dotenv/config';
import { z } from 'zod';

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes'].includes(v.toLowerCase())));

const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().positive().default(3333),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    CORS_ORIGIN: z.string().default('*'),

    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url().default('redis://localhost:6379'),

    JWT_SECRET: z.string().min(16, 'JWT_SECRET deve ter ao menos 16 caracteres'),
    JWT_EXPIRES_IN: z.string().default('12h'),

    TRACKER_PROVIDER: z.enum(['traccar', 'mock']).default('mock'),
    TRACCAR_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    TRACCAR_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    TRACCAR_USER: z.preprocess(emptyToUndefined, z.string().optional()),
    TRACCAR_PASSWORD: z.preprocess(emptyToUndefined, z.string().optional()),
    TRACKER_WEBHOOK_SECRET: z.string().min(12, 'TRACKER_WEBHOOK_SECRET deve ter ao menos 12 caracteres'),
    TRACKER_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
    TRACKER_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    BLOCK_MAX_SPEED_KMH: z.coerce.number().positive().default(5),

    S3_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()),
    S3_REGION: z.string().default('us-east-1'),
    S3_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    S3_SECRET_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    S3_BUCKET: z.string().default('mobloc'),

    /** Desliga o rate limit (testes). */
    RATE_LIMIT_DISABLED: booleanish.default(false),
  })
  .superRefine((env, ctx) => {
    if (env.TRACKER_PROVIDER !== 'traccar') return;
    if (!env.TRACCAR_BASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['TRACCAR_BASE_URL'], message: 'Obrigatório quando TRACKER_PROVIDER=traccar' });
    }
    if (!env.TRACCAR_TOKEN && !(env.TRACCAR_USER && env.TRACCAR_PASSWORD)) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRACCAR_TOKEN'],
        message: 'Informe TRACCAR_TOKEN ou TRACCAR_USER + TRACCAR_PASSWORD quando TRACKER_PROVIDER=traccar',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const detalhes = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Variáveis de ambiente inválidas:\n${detalhes}`);
  }
  return parsed.data;
}
