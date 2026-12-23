import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MockSignatureProvider } from '@/integrations/signature';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const clicksign = new MockSignatureProvider();

beforeAll(async () => {
  ctx = await createTestContext({ signature: clicksign, env: { CLICKSIGN_AUTH: 'navegador' } });
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  clicksign.envelopes.clear();
  base = await seedBase(ctx);
});

describe('Clicksign dentro do app (assinatura embutida)', () => {
  it('o envelope não manda link; o app recebe o signatário e o endereço do widget', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const loc = await ctx.app.inject({ method: 'POST', url: '/api/v1/locacoes', headers: auth(base.adminToken), payload: { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id } });
    expect(loc.statusCode, loc.body).toBe(201);
    const contrato = await ctx.prisma.contrato.findFirstOrThrow({ where: { locacaoId: loc.json().id } });
    const env = clicksign.envelopes.get(contrato.envelopeId!)!;
    expect(env.autenticacao).toBe('navegador');
    expect(env.notificacoes).toBe(0);
    // O nome do envelope (visto pelo cliente na Clicksign) não leva o chassi.
    expect(env.nome).not.toContain(moto.chassi);

    const r = await ctx.app.inject({ method: 'GET', url: `/api/v1/me/contratos/${contrato.id}/assinatura-embutida`, headers: auth(base.clienteToken) });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ signatarioId: env.signatarioId, endpoint: 'https://sandbox.clicksign.com' });

    // Reenviar não dispara link (o cliente assina na tela do contrato).
    await ctx.app.inject({ method: 'POST', url: `/api/v1/me/contratos/${contrato.id}/reenviar`, headers: auth(base.clienteToken) });
    expect(env.notificacoes).toBe(0);
  });
});
