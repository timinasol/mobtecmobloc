import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
});

async function funcionario() {
  return ctx.prisma.user.create({ data: { tenantId: base.tenant.id, nome: 'Operador', email: 'operador@teste.com', senhaHash: await bcrypt.hash('senha123', 4), role: Role.OPERACAO } });
}
const login = (body: object) => ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'user-agent': 'Navegador de teste' }, payload: body });

describe('login, manter conectado e log de acesso', () => {
  it('manter conectado emite sessão longa e registra login, senha errada, tela e saída', async () => {
    const u = await funcionario();
    expect((await login({ login: 'operador@teste.com', senha: 'errada1' })).statusCode).toBe(401);

    const curto = (await login({ login: 'operador@teste.com', senha: 'senha123' })).json() as { token: string };
    const longo = (await login({ login: 'operador@teste.com', senha: 'senha123', manterConectado: true })).json() as { token: string };
    const exp = (t: string) => (ctx.app.jwt.decode(t) as { exp: number; iat: number });
    expect(exp(curto.token).exp - exp(curto.token).iat).toBeLessThanOrEqual(24 * 3600);
    expect(exp(longo.token).exp - exp(longo.token).iat).toBeGreaterThanOrEqual(29 * 24 * 3600);

    expect((await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/tela', headers: auth(longo.token), payload: { tela: '/painel/financeiro' } })).statusCode).toBe(204);
    expect((await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/sair', headers: auth(longo.token) })).statusCode).toBe(204);

    const r = await ctx.app.inject({ method: 'GET', url: `/api/v1/admin/atividades?usuarioId=${u.id}`, headers: auth(base.tokenPara(Role.ADMIN)) });
    expect(r.statusCode, r.body).toBe(200);
    const itens = (r.json() as { data: Array<{ tipo: string; descricao: string | null; dispositivo: string | null }> }).data;
    expect(itens.map((i) => i.tipo)).toEqual(['LOGOUT', 'TELA', 'LOGIN', 'LOGIN', 'LOGIN_FALHOU']);
    expect(itens[1]!.descricao).toBe('/painel/financeiro');
    expect(itens[2]!.descricao).toBe('Manter conectado');
    expect(itens[4]!.dispositivo).toBe('Navegador de teste');

    // Sem permissão de auditoria/usuários, não vê o log.
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/atividades', headers: auth(base.tokenPara(Role.OPERACAO)) })).statusCode).toBe(403);
  });

  it('usuário desativado perde a sessão longa', async () => {
    const u = await funcionario();
    const { token } = (await login({ login: 'operador@teste.com', senha: 'senha123', manterConectado: true })).json() as { token: string };
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/motos', headers: auth(token) })).statusCode).toBe(200);
    await ctx.prisma.user.update({ where: { id: u.id }, data: { ativo: false } });
    // O cache de 1 min já tem o usuário como ativo: um app novo (cache vazio) recusa.
    const outro = await createTestContext();
    try {
      expect((await outro.app.inject({ method: 'GET', url: '/api/v1/motos', headers: auth(token) })).statusCode).toBe(401);
    } finally {
      await closeTestContext(outro);
    }
  });
});
