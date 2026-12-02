import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PERMISSOES_PADRAO, Role, TODAS_PERMISSOES } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, imei, resetDb, seedBase, vin, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
});

const moto = () => ({ nome: 'Moto P', imeiRastreador: imei(), cpfCnpjPagador: '52998224725', chassi: vin() });
const criarMoto = (token: string) => ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(token), payload: moto() });
const salvar = (perfis: Record<string, string[] | null>, token = base.adminToken) =>
  ctx.app.inject({ method: 'PUT', url: '/api/v1/admin/permissoes', headers: auth(token), payload: { perfis } });

describe('permissões por perfil', () => {
  it('sem nada salvo, vale o padrão (igual às regras antigas)', async () => {
    expect((await criarMoto(base.tokenPara(Role.OPERACAO))).statusCode).toBe(201);
    const fin = await criarMoto(base.tokenPara(Role.FINANCEIRO));
    expect(fin.statusCode).toBe(403);
    expect(fin.json().error.code).toBe('SEM_PERMISSAO');

    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/permissoes', headers: auth(base.adminToken) });
    expect(res.statusCode).toBe(200);
    const op = res.json().perfis.find((p: { perfil: string }) => p.perfil === 'OPERACAO');
    expect(op).toMatchObject({ permissoes: PERMISSOES_PADRAO.OPERACAO, personalizado: false });
  });

  it('ADMIN tira e dá permissões; vale na hora e fica na auditoria', async () => {
    const semGerenciar = PERMISSOES_PADRAO.OPERACAO.filter((p) => p !== 'motos.gerenciar');
    const r = await salvar({ OPERACAO: semGerenciar, FINANCEIRO: [...PERMISSOES_PADRAO.FINANCEIRO, 'motos.gerenciar'] });
    expect(r.statusCode).toBe(200);

    expect((await criarMoto(base.tokenPara(Role.OPERACAO))).statusCode).toBe(403);
    expect((await criarMoto(base.tokenPara(Role.FINANCEIRO))).statusCode).toBe(201);
    // Outras permissões da Operação continuam valendo.
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/motos', headers: auth(base.tokenPara(Role.OPERACAO)) })).statusCode).toBe(200);

    expect(await ctx.prisma.auditLog.count({ where: { acao: 'PERMISSOES_ALTERADAS' } })).toBe(1);
  });

  it('null volta o perfil ao padrão', async () => {
    await salvar({ OPERACAO: [] });
    expect((await criarMoto(base.tokenPara(Role.OPERACAO))).statusCode).toBe(403);
    await salvar({ OPERACAO: null });
    expect((await criarMoto(base.tokenPara(Role.OPERACAO))).statusCode).toBe(201);
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/permissoes', headers: auth(base.adminToken) });
    expect(res.json().perfis.find((p: { perfil: string }) => p.perfil === 'OPERACAO').personalizado).toBe(false);
  });

  it('ADMIN não entra na matriz e mantém acesso total', async () => {
    expect((await salvar({ ADMIN: [] })).statusCode).toBe(400);
    await salvar({ OPERACAO: [], FINANCEIRO: [], ATENDIMENTO: [], VISTORIADOR: [] });
    expect((await criarMoto(base.adminToken)).statusCode).toBe(201);
    const minhas = await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/permissoes/minhas', headers: auth(base.adminToken) });
    expect(minhas.json().permissoes).toEqual(TODAS_PERMISSOES);
  });

  it('só o ADMIN vê e edita a matriz, mesmo que outro perfil tenha todas as permissões', async () => {
    await salvar({ OPERACAO: TODAS_PERMISSOES });
    const op = base.tokenPara(Role.OPERACAO);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/permissoes', headers: auth(op) })).statusCode).toBe(403);
    expect((await salvar({ OPERACAO: TODAS_PERMISSOES }, op)).statusCode).toBe(403);
  });

  it('recusa permissão inexistente', async () => {
    expect((await salvar({ OPERACAO: ['motos.voar'] })).statusCode).toBe(400);
  });

  it('/minhas devolve as permissões efetivas do perfil logado', async () => {
    await salvar({ VISTORIADOR: ['vistorias.ver', 'vistorias.realizar'] });
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/admin/permissoes/minhas', headers: auth(base.tokenPara(Role.VISTORIADOR)) });
    expect(res.json()).toEqual({ role: 'VISTORIADOR', permissoes: ['vistorias.ver', 'vistorias.realizar'] });
  });

  it('cliente continua usando as rotas do app que aceitam cliente, e não as da equipe', async () => {
    await salvar({ OPERACAO: [], FINANCEIRO: [], ATENDIMENTO: [], VISTORIADOR: [] });
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/locacoes', headers: auth(base.clienteToken) })).statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/motos', headers: auth(base.clienteToken) })).statusCode).toBe(403);
  });
});
