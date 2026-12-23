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

type Resultado = { excluidos: string[]; recusados: Array<{ id: string; code: string; mensagem: string }> };
const api = (method: 'GET' | 'POST', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });
const lote = (modulo: string, ids: string[], token = base.adminToken) => api('POST', `/${modulo}/excluir-lote`, token, { ids, motivo: 'Limpeza de testes' });

async function abrirLocacao() {
  const moto = await criarMoto(ctx, base.tenant.id);
  const r = await api('POST', '/locacoes', base.adminToken, { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
  expect(r.statusCode, r.body).toBe(201);
  return { id: (r.json() as { id: string }).id, moto };
}

describe('excluir várias de uma vez', () => {
  it('locações: exclui as que podem e devolve as recusadas com o motivo', async () => {
    const a = await abrirLocacao();
    const b = await abrirLocacao();
    const c = await abrirLocacao();
    await ctx.prisma.locacao.update({ where: { id: c.id }, data: { status: 'ATIVA' } });
    const r = await lote('locacoes', [a.id, b.id, c.id, 'nao-existe']);
    expect(r.statusCode, r.body).toBe(200);
    const res = r.json() as Resultado;
    expect(res.excluidos.sort()).toEqual([a.id, b.id].sort());
    expect(res.recusados).toEqual([
      expect.objectContaining({ id: c.id, code: 'LOCACAO_EM_USO' }),
      expect.objectContaining({ id: 'nao-existe', code: 'NOT_FOUND' }),
    ]);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'LOCACAO_EXCLUIDA' } })).toBe(2);
    // A moto das excluídas volta para a frota.
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: a.moto.id } })).status).toBe('DISPONIVEL');
  });

  it('reservas: aguardando pagamento é cancelada e excluída, paga valendo é recusada, some da lista', async () => {
    const m1 = await criarMoto(ctx, base.tenant.id);
    const m2 = await criarMoto(ctx, base.tenant.id);
    const r1 = (await api('POST', '/reservas', base.adminToken, { clienteId: base.cliente.id, motoId: m1.id, planoId: base.plano.id })).json() as { id: string };
    const paga = await ctx.prisma.reserva.create({ data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId: m2.id, planoId: base.plano.id, status: 'CONFIRMADA', expiraEm: new Date(Date.now() + 3_600_000) } });
    const res = (await lote('reservas', [r1.id, paga.id])).json() as Resultado;
    expect(res.excluidos).toEqual([r1.id]);
    expect(res.recusados).toEqual([expect.objectContaining({ id: paga.id, code: 'RESERVA_PAGA' })]);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: m1.id } })).status).toBe('DISPONIVEL');
    const lista = (await api('GET', '/reservas', base.adminToken)).json() as Array<{ id: string }>;
    expect(lista.map((x) => x.id)).toEqual([paga.id]);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'RESERVA_EXCLUIDA', entidadeId: r1.id } })).toBe(1);
  });

  it('vistorias: só de locação encerrada ou cancelada', async () => {
    const enc = await abrirLocacao();
    const ativa = await abrirLocacao();
    await ctx.prisma.locacao.update({ where: { id: enc.id }, data: { status: 'ENCERRADA' } });
    await ctx.prisma.locacao.update({ where: { id: ativa.id }, data: { status: 'ATIVA' } });
    const nova = (locacaoId: string, motoId: string) => ctx.prisma.vistoria.create({ data: { tenantId: base.tenant.id, locacaoId, motoId, tipo: 'ENTREGA', chassiConferido: 'X', vistoriadorId: base.admin.id } });
    const v1 = await nova(enc.id, enc.moto.id);
    const v2 = await nova(ativa.id, ativa.moto.id);
    const res = (await lote('vistorias', [v1.id, v2.id])).json() as Resultado;
    expect(res.excluidos).toEqual([v1.id]);
    expect(res.recusados).toEqual([expect.objectContaining({ id: v2.id, code: 'VISTORIA_EM_USO' })]);
    const lista = (await api('GET', '/vistorias', base.adminToken)).json() as { data: Array<{ id: string }> };
    expect(lista.data.map((x) => x.id)).toEqual([v2.id]);
  });

  it('clientes: anonimiza os que podem; com locação em andamento fica', async () => {
    const outro = await ctx.prisma.user.create({ data: { tenantId: base.tenant.id, role: 'CLIENTE', nome: 'Sem Locação', email: 'sem@teste.com', senhaHash: 'x' } });
    await abrirLocacao();
    const res = (await lote('clientes', [outro.id, base.cliente.id])).json() as Resultado;
    expect(res.excluidos).toEqual([outro.id]);
    expect(res.recusados).toEqual([expect.objectContaining({ id: base.cliente.id, code: 'LOCACAO_VIGENTE' })]);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: outro.id } })).nome).toBe('Titular anonimizado');
  });

  it('sem permissão é recusado; operação não exclui reservas nem vistorias por padrão', async () => {
    for (const m of ['locacoes', 'reservas', 'vistorias', 'clientes']) {
      expect((await lote(m, ['x'], base.tokenPara(Role.OPERACAO))).statusCode).toBe(403);
    }
    expect((await lote('locacoes', ['x'], base.clienteToken)).statusCode).toBe(403);
  });

  it('valida a entrada: lista vazia, mais de 100 e motivo curto', async () => {
    expect((await api('POST', '/locacoes/excluir-lote', base.adminToken, { ids: [], motivo: 'ok ok' })).statusCode).toBe(400);
    expect((await api('POST', '/locacoes/excluir-lote', base.adminToken, { ids: Array.from({ length: 101 }, (_, i) => `id${i}`), motivo: 'ok ok' })).statusCode).toBe(400);
    expect((await api('POST', '/locacoes/excluir-lote', base.adminToken, { ids: ['a'], motivo: 'x' })).statusCode).toBe(400);
  });
});
