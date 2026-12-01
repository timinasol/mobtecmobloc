import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashSenha } from '@/modules/auth/service';
import { closeTestContext, createTestContext, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
  await ctx.prisma.user.updateMany({ data: { senhaHash: await hashSenha('senha-forte') } });
});

const login = (payload: object) => ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload });

describe('POST /api/v1/auth/login', () => {
  it('autentica por e-mail e o token dá acesso às rotas administrativas', async () => {
    const res = await login({ login: base.admin.email.toUpperCase(), senha: 'senha-forte' });
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ id: base.admin.id, role: 'ADMIN', tenantId: base.tenant.id });
    const motos = await ctx.app.inject({ url: '/api/v1/motos', headers: { authorization: `Bearer ${res.json().token}` } });
    expect(motos.statusCode).toBe(200);
  });

  it('autentica por CPF formatado', async () => {
    const cpf = base.cliente.cpf!;
    const formatado = `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
    const res = await login({ login: formatado, senha: 'senha-forte' });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.role).toBe('CLIENTE');
  });

  it('recusa senha errada e usuário inexistente com a mesma mensagem', async () => {
    const a = await login({ login: base.admin.email, senha: 'errada123' });
    const b = await login({ login: 'ninguem@teste.com', senha: 'errada123' });
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(a.json().error).toEqual(b.json().error);
  });

  it('recusa usuário inativo', async () => {
    await ctx.prisma.user.update({ where: { id: base.admin.id }, data: { ativo: false } });
    expect((await login({ login: base.admin.email, senha: 'senha-forte' })).json().error.code).toBe('USER_INACTIVE');
  });

  it('token inválido → 401 no formato padrão', async () => {
    const res = await ctx.app.inject({ url: '/api/v1/motos', headers: { authorization: 'Bearer invalido' } });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: { code: 'UNAUTHORIZED', message: expect.any(String) } });
  });
});
