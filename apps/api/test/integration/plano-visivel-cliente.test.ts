import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  base = await seedBase(ctx);
});

const api = (method: 'GET' | 'POST' | 'PATCH', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

describe('plano só da equipe (visivelCliente = false)', () => {
  it('some da Área do cliente, o cliente não reserva com ele e a equipe continua usando', async () => {
    const admin = base.tokenPara(Role.ADMIN);
    const r = await api('POST', '/planos', admin, { nome: 'Palace Hotel', tipo: 'DIARIO', duracaoDias: 1, valorCentavos: 5000, visivelCliente: false });
    expect(r.statusCode, r.body).toBe(201);
    const palace = r.json() as { id: string; visivelCliente: boolean };
    expect(palace.visivelCliente).toBe(false);

    const doCliente = (await api('GET', '/planos', base.clienteToken)).json() as Array<{ id: string }>;
    expect(doCliente.map((p) => p.id)).not.toContain(palace.id);
    expect(doCliente.map((p) => p.id)).toContain(base.plano.id);
    const daEquipe = (await api('GET', '/planos', admin)).json() as Array<{ id: string }>;
    expect(daEquipe.map((p) => p.id)).toContain(palace.id);

    const moto = await criarMoto(ctx, base.tenant.id);
    const reserva = await api('POST', '/me/reservas', base.clienteToken, { motoId: moto.id, planoId: palace.id });
    expect(reserva.statusCode, reserva.body).toBe(404);

    const loc = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: palace.id });
    expect(loc.statusCode, loc.body).toBe(201);
  });
});
