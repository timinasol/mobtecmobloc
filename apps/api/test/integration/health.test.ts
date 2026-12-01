import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestContext, createTestContext, type TestContext } from '../helpers/app';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));

describe('GET /health', () => {
  it('reporta API e banco', async () => {
    const res = await ctx.app.inject({ url: '/health' });
    const body = res.json();
    expect(body.checks.api.status).toBe('up');
    expect(body.checks.database.status).toBe('up');
    expect(['ok', 'degraded']).toContain(body.status);
  });

  it('expõe o OpenAPI com as rotas da Fase 1', async () => {
    const spec = (await ctx.app.inject({ url: '/docs/json' })).json();
    for (const rota of [
      '/api/v1/auth/login',
      '/api/v1/motos/',
      '/api/v1/motos/{id}',
      '/api/v1/motos/chassi/{chassi}',
      '/api/v1/motos/{id}/status',
      '/api/v1/motos/{id}/telemetria',
      '/api/v1/motos/{id}/bloqueio',
      '/api/v1/locacoes/',
      '/api/v1/locacoes/{id}',
      '/api/v1/locacoes/{id}/renovar',
      '/api/v1/webhooks/tracker',
      '/health',
    ]) {
      expect(spec.paths, rota).toHaveProperty([rota]);
    }
  });
});
