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

describe('plano por horas', () => {
  it('cria plano de 4 h, a locação vence 4 h depois e o contrato diz "4 horas"', async () => {
    const admin = base.tokenPara(Role.ADMIN);
    const r = await api('POST', '/planos', admin, { nome: 'Passeio 4h', tipo: 'PERSONALIZADO', duracaoDias: 7, duracaoHoras: 4, valorCentavos: 3000, caucaoCentavos: 0 });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toMatchObject({ duracaoHoras: 4, duracaoDias: 1 });
    const planos = (await api('GET', '/planos', base.clienteToken)).json() as Array<{ nome: string; duracaoHoras: number | null }>;
    expect(planos.find((p) => p.nome === 'Passeio 4h')?.duracaoHoras).toBe(4);

    const moto = await criarMoto(ctx, base.tenant.id);
    const loc = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: r.json().id });
    expect(loc.statusCode, loc.body).toBe(201);
    const l = loc.json() as { dataInicio: string; dataFim: string };
    expect(new Date(l.dataFim).getTime() - new Date(l.dataInicio).getTime()).toBe(4 * 3_600_000);
    const contrato = (await api('GET', '/me/contratos', base.clienteToken)).json()[0] as { conteudoRenderizado: string };
    expect(contrato.conteudoRenderizado).toContain('Por hora – plano Passeio 4h (4 horas)');

    // Voltar para dias tira as horas.
    const dias = await api('PATCH', `/planos/${r.json().id}`, admin, { duracaoDias: 2, duracaoHoras: null });
    expect(dias.json()).toMatchObject({ duracaoDias: 2, duracaoHoras: null });
  });
});

describe('ponto de retirada e devolução', () => {
  it('liga o ponto às motos sem ponto e motos novas já nascem com ele', async () => {
    const semPonto = await criarMoto(ctx, base.tenant.id);
    const p = await api('POST', '/pontos', base.tokenPara(Role.ADMIN), { nome: 'Mobloc Centro', endereco: 'Praça Manoel Bonito, 164 - Centro, Araguari - MG, 38440-076', lat: -18.6466, lng: -48.1873 });
    expect(p.statusCode, p.body).toBe(201);
    const v = await api('POST', `/pontos/${p.json().id}/vincular-motos`, base.tokenPara(Role.ADMIN), { todas: false });
    expect(v.json()).toEqual({ motos: 1 });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: semPonto.id } })).pontoRetiradaId).toBe(p.json().id);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'PONTO_VINCULADO_MOTOS' } })).toBe(1);

    const nova = await api('POST', '/motos', base.tokenPara(Role.ADMIN), { nome: 'Moto nova', imeiRastreador: '869999999999991', cpfCnpjPagador: '11222333000181', chassi: '9BWZZZ377VT004251' });
    expect(nova.statusCode, nova.body).toBe(201);
    expect(nova.json().pontoRetiradaId).toBe(p.json().id);
  });
});
