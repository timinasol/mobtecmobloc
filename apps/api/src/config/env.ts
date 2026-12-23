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
    /** Validade da sessão com "manter conectado" marcado no login. */
    JWT_LEMBRAR_EXPIRES_IN: z.string().default('30d'),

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

    // ─── Pagamentos ───
    PAYMENT_PROVIDER: z.enum(['pagarme', 'mock']).default('mock'),
    PAGARME_BASE_URL: z.string().url().default('https://api.pagar.me/core/v5'),
    PAGARME_SECRET_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Chave pública (pk_...) — usada só pelo app/painel para tokenizar cartão. */
    PAGARME_PUBLIC_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Basic Auth configurado no webhook do dashboard Pagar.me. */
    PAGARME_WEBHOOK_USER: z.preprocess(emptyToUndefined, z.string().optional()),
    PAGARME_WEBHOOK_PASSWORD: z.preprocess(emptyToUndefined, z.string().optional()),
    PAGARME_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),

    // ─── Assinatura eletrônica ───
    /** interno = assinatura no próprio app · clicksign = Clicksign API v3 · mock = simulado */
    SIGNATURE_PROVIDER: z.enum(['interno', 'clicksign', 'mock']).default('interno'),
    CLICKSIGN_BASE_URL: z.string().url().default('https://sandbox.clicksign.com/api/v3'),
    CLICKSIGN_ACCESS_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    CLICKSIGN_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Autenticação do signatário: token por e-mail, WhatsApp ou SMS. */
    CLICKSIGN_AUTH: z.enum(['email', 'whatsapp', 'sms', 'navegador']).default('email'),
    CLICKSIGN_PRAZO_DIAS: z.coerce.number().int().min(1).max(90).default(7),
    CLICKSIGN_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),

    // ─── Armazenamento ───
    STORAGE_PROVIDER: z.enum(['s3', 'local', 'memory']).default('s3'),
    /** Diretório dos arquivos quando STORAGE_PROVIDER=local (volume Docker em produção). */
    STORAGE_LOCAL_DIR: z.string().default('./storage'),
    /** URL pública da API (links de download do armazenamento local). */
    PUBLIC_API_URL: z.string().url().default('http://localhost:3333'),
    S3_FORCE_PATH_STYLE: booleanish.default(true),
    S3_PUBLIC_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** 32 bytes em base64 — criptografia AES-256-GCM dos documentos pessoais (LGPD). */
    DOCUMENT_ENCRYPTION_KEY: z.preprocess(emptyToUndefined, z.string().optional()),

    // ─── Notificações ───
    NOTIFICATION_PROVIDER: z.enum(['log', 'real']).default('log'),
    /** Chaves VAPID do Web Push (notificações do webapp). Em branco: derivadas do JWT_SECRET. */
    WEB_PUSH_PUBLIC_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    WEB_PUSH_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Contato enviado ao serviço de push (mailto: ou https://). Em branco: APP_URL. */
    WEB_PUSH_SUBJECT: z.preprocess(emptyToUndefined, z.string().optional()),
    SMTP_URL: z.preprocess(emptyToUndefined, z.string().optional()),
    SMTP_FROM: z.preprocess(emptyToUndefined, z.string().optional()),
    EMAIL_FROM: z.string().default('Mobloc <nao-responda@mobloc.com.br>'),
    WHATSAPP_API_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    WHATSAPP_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Chave da Evolution API instalada pelo deploy (a mesma do serviço `whatsapp`); usada quando o painel deixa a chave em branco. */
    EVOLUTION_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /**
     * Endereço da API visto pela Evolution, para ela avisar mensagens e conexão em tempo real
     * (no deploy: http://api:3333). Sem ele, o painel não recebe as mensagens do WhatsApp.
     */
    WHATSAPP_WEBHOOK_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),

    // ─── Jobs / App ───
    /** Roda os workers BullMQ dentro do processo da API (em produção prefira `pnpm worker`). */
    JOBS_IN_PROCESS: booleanish.default(false),
    APP_URL: z.string().url().default('http://localhost:3000'),
    METRICS_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),

    /** Swagger em /docs (desligue em produção se a API for pública). */
    DOCS_ENABLED: booleanish.default(true),

    /** Desliga o rate limit (testes). */
    RATE_LIMIT_DISABLED: booleanish.default(false),
  })
  .superRefine((env, ctx) => {
    if (env.SIGNATURE_PROVIDER === 'clicksign' && !env.CLICKSIGN_ACCESS_TOKEN) {
      ctx.addIssue({ code: 'custom', path: ['CLICKSIGN_ACCESS_TOKEN'], message: 'Obrigatório quando SIGNATURE_PROVIDER=clicksign' });
    }
    if (env.NODE_ENV === 'production' && env.SIGNATURE_PROVIDER === 'clicksign' && !env.CLICKSIGN_WEBHOOK_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['CLICKSIGN_WEBHOOK_SECRET'], message: 'Configure o segredo HMAC do webhook da Clicksign em produção' });
    }
    if (env.PAYMENT_PROVIDER === 'pagarme' && !env.PAGARME_SECRET_KEY) {
      ctx.addIssue({ code: 'custom', path: ['PAGARME_SECRET_KEY'], message: 'Obrigatório quando PAYMENT_PROVIDER=pagarme' });
    }
    if (env.NODE_ENV === 'production') {
      if (env.CORS_ORIGIN === '*') ctx.addIssue({ code: 'custom', path: ['CORS_ORIGIN'], message: 'Em produção defina as origens permitidas (painel)' });
      if (env.JWT_SECRET.length < 32 || env.JWT_SECRET.startsWith('troque')) ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'Use um segredo forte (≥ 32 caracteres) em produção' });
      if (env.TRACKER_WEBHOOK_SECRET.startsWith('troque')) ctx.addIssue({ code: 'custom', path: ['TRACKER_WEBHOOK_SECRET'], message: 'Troque o segredo padrão do webhook' });
      if (env.PAYMENT_PROVIDER === 'pagarme' && !(env.PAGARME_WEBHOOK_USER && env.PAGARME_WEBHOOK_PASSWORD)) {
        ctx.addIssue({ code: 'custom', path: ['PAGARME_WEBHOOK_USER'], message: 'Configure o Basic Auth do webhook da Pagar.me em produção' });
      }
    }
    if (env.NODE_ENV === 'production' && env.STORAGE_PROVIDER === 'memory') {
      ctx.addIssue({ code: 'custom', path: ['STORAGE_PROVIDER'], message: 'Em produção use local ou s3 (memory perde os arquivos ao reiniciar)' });
    }
    if (env.NODE_ENV === 'production' && !env.DOCUMENT_ENCRYPTION_KEY) {
      ctx.addIssue({ code: 'custom', path: ['DOCUMENT_ENCRYPTION_KEY'], message: 'Obrigatório em produção (LGPD)' });
    }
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
