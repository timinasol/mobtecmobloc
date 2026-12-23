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

const api = (method: 'GET' | 'POST' | 'DELETE', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

describe('excluir cliente pelo painel', () => {
  it('ADMIN exclui: dados pessoais somem, a lista não mostra mais e fica na auditoria', async () => {
    const r = await api('DELETE', `/clientes/${base.cliente.id}`, base.tokenPara(Role.ADMIN), { confirmar: true });
    expect(r.statusCode, r.body).toBe(200);
    const u = await ctx.prisma.user.findUniqueOrThrow({ where: { id: base.cliente.id } });
    expect(u).toMatchObject({ nome: 'Titular anonimizado', cpf: null, telefone: null, ativo: false });
    expect(u.deletedAt).not.toBeNull();
    const lista = (await api('GET', '/clientes', base.tokenPara(Role.ADMIN))).json() as { data: Array<{ id: string }> };
    expect(lista.data.map((c) => c.id)).not.toContain(base.cliente.id);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'CLIENTE_EXCLUIDO', entidadeId: base.cliente.id } })).toBe(1);
    expect((await api('GET', `/clientes/${base.cliente.id}`, base.tokenPara(Role.ADMIN))).statusCode).toBe(404);
  });

  it('sem a permissão (operação) é recusado', async () => {
    const r = await api('DELETE', `/clientes/${base.cliente.id}`, base.tokenPara(Role.OPERACAO), { confirmar: true });
    expect(r.statusCode).toBe(403);
  });

  it('com locação em andamento é recusado', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const loc = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
    expect(loc.statusCode, loc.body).toBe(201);
    const r = await api('DELETE', `/clientes/${base.cliente.id}`, base.tokenPara(Role.ADMIN), { confirmar: true });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('LOCACAO_VIGENTE');
  });
});
