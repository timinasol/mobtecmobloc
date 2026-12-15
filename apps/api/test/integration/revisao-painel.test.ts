import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
});

const api = (method: 'GET' | 'POST', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

describe('central de alertas', () => {
  it('filtro "resolvido=false" traz só os abertos (e "true" só os resolvidos)', async () => {
    const t = base.tenant.id;
    await ctx.prisma.alerta.create({ data: { tenantId: t, tipo: 'BATERIA_BAIXA', severidade: 'ATENCAO', mensagem: 'aberto' } });
    await ctx.prisma.alerta.create({ data: { tenantId: t, tipo: 'BATERIA_BAIXA', severidade: 'ATENCAO', mensagem: 'resolvido', resolvido: true, resolvidoEm: new Date() } });
    const admin = base.tokenPara(Role.ADMIN);
    const abertos = (await api('GET', '/alertas?resolvido=false', admin)).json() as { data: Array<{ mensagem: string }> };
    expect(abertos.data.map((a) => a.mensagem)).toEqual(['aberto']);
    const resolvidos = (await api('GET', '/alertas?resolvido=true', admin)).json() as { data: Array<{ mensagem: string }> };
    expect(resolvidos.data.map((a) => a.mensagem)).toEqual(['resolvido']);
  });
});

describe('financeiro', () => {
  it('pagamento de reserva mostra o cliente', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const r = await api('POST', '/me/reservas', base.clienteToken, { motoId: moto.id, planoId: base.plano.id });
    expect(r.statusCode, r.body).toBe(201);
    const lista = (await api('GET', '/pagamentos', base.tokenPara(Role.FINANCEIRO))).json() as { data: Array<{ reservaId: string | null; reserva: { cliente: { nome: string } } | null }> };
    const pag = lista.data.find((p) => p.reservaId === r.json().id);
    expect(pag?.reserva?.cliente.nome).toBe(base.cliente.nome);
  });
});
