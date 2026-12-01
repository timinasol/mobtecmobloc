import { describe, expect, it } from 'vitest';
import { loadEnv } from '@/config/env';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
  TRACKER_WEBHOOK_SECRET: 'y'.repeat(16),
};

describe('validação de env', () => {
  it('aplica defaults', () => {
    const env = loadEnv(base);
    expect(env).toMatchObject({ PORT: 3333, TRACKER_PROVIDER: 'mock', BLOCK_MAX_SPEED_KMH: 5 });
  });

  it('exige credenciais do Traccar quando TRACKER_PROVIDER=traccar', () => {
    expect(() => loadEnv({ ...base, TRACKER_PROVIDER: 'traccar' })).toThrow(/TRACCAR_BASE_URL[\s\S]*TRACCAR_TOKEN/);
    expect(
      loadEnv({ ...base, TRACKER_PROVIDER: 'traccar', TRACCAR_BASE_URL: 'https://t.example.com', TRACCAR_TOKEN: 'abc' }).TRACKER_PROVIDER,
    ).toBe('traccar');
  });

  it('rejeita segredos curtos', () => {
    expect(() => loadEnv({ ...base, JWT_SECRET: 'curto' })).toThrow(/JWT_SECRET/);
  });

  it('endurece a configuração em produção', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/CORS_ORIGIN[\s\S]*DOCUMENT_ENCRYPTION_KEY/);
    const ok = loadEnv({ ...base, NODE_ENV: 'production', CORS_ORIGIN: 'https://painel.mobloc.com.br', DOCUMENT_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64') });
    expect(ok.NODE_ENV).toBe('production');
  });
});
