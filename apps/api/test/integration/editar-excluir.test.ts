import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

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

async function abrirLocacao() {
  const moto = await criarMoto(ctx, base.tenant.id);
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/api/v1/locacoes',
    headers: auth(base.adminToken),
    payload: { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, dataInicio: '2026-12-01T10:00:00.000Z' },
  });
  expect(res.statusCode).toBe(201);
  return { loc: res.json() as { id: string; pagamentos: Array<{ id: string }> }, moto };
}

const editar = (id: string, payload: Record<string, unknown>, token = base.adminToken) =>
  ctx.app.inject({ method: 'PATCH', url: `/api/v1/locacoes/${id}`, headers: auth(token), payload });
const excluir = (id: string, token = base.adminToken) =>
  ctx.app.inject({ method: 'DELETE', url: `/api/v1/locacoes/${id}`, headers: auth(token), payload: { motivo: 'Lançada por engano' } });

describe('PATCH /locacoes/:id — editar', () => {
  it('muda datas, valor e caução e ajusta a cobrança em aberto (auditado)', async () => {
    const { loc } = await abrirLocacao();
    const res = await editar(loc.id, { dataFim: '2026-12-10T10:00:00.000Z', valorCentavos: 20000, caucaoCentavos: 10000, observacoes: 'Desconto combinado' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ valorCentavos: 20000, caucaoCentavos: 10000, dataFim: '2026-12-10T10:00:00.000Z', observacoes: 'Desconto combinado' });
    expect(res.json().pagamentos[0].valorCentavos).toBe(30000);
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { acao: 'LOCACAO_EDITADA', entidadeId: loc.id } });
    expect(log.antes).toMatchObject({ valorCentavos: 24900, caucaoCentavos: 30000 });
  });

  it('recusa devolução antes do início', async () => {
    const { loc } = await abrirLocacao();
    const res = await editar(loc.id, { dataFim: '2026-11-30T10:00:00.000Z' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('DATAS_INVALIDAS');
  });

  it('recusa mudar valor com o pagamento já recebido', async () => {
    const { loc } = await abrirLocacao();
    await ctx.prisma.pagamento.update({ where: { id: loc.pagamentos[0]!.id }, data: { status: 'PAGO', pagoEm: new Date() } });
    const res = await editar(loc.id, { valorCentavos: 1000 });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('PAGAMENTO_NAO_ABERTO');
  });

  it('recusa mudar valor com cobrança já enviada ao cliente', async () => {
    const { loc } = await abrirLocacao();
    await ctx.prisma.pagamento.update({ where: { id: loc.pagamentos[0]!.id }, data: { gatewayId: 'or_teste' } });
    expect((await editar(loc.id, { valorCentavos: 1000 })).json().error.code).toBe('COBRANCA_ENVIADA');
  });

  it('locação vencida com nova devolução no futuro volta a ATIVA', async () => {
    const { loc } = await abrirLocacao();
    await ctx.prisma.locacao.update({ where: { id: loc.id }, data: { status: 'VENCIDA' } });
    const futuro = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const res = await editar(loc.id, { dataFim: futuro });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('ATIVA');
  });

  it('encerrada: só observações', async () => {
    const { loc } = await abrirLocacao();
    await ctx.prisma.locacao.update({ where: { id: loc.id }, data: { status: 'ENCERRADA' } });
    expect((await editar(loc.id, { valorCentavos: 1 })).json().error.code).toBe('LOCACAO_FECHADA');
    expect((await editar(loc.id, { observacoes: 'Cliente devolveu limpa' })).statusCode).toBe(200);
  });

  it('respeita a permissão: atendimento não edita por padrão', async () => {
    const { loc } = await abrirLocacao();
    expect((await editar(loc.id, { observacoes: 'x' }, base.tokenPara(Role.ATENDIMENTO))).statusCode).toBe(403);
    expect((await editar(loc.id, { observacoes: 'x' }, base.tokenPara(Role.OPERACAO))).statusCode).toBe(200);
  });
});

describe('DELETE /locacoes/:id — excluir', () => {
  it('não iniciada: cancela, libera a moto, cancela a cobrança e some da lista', async () => {
    const { loc, moto } = await abrirLocacao();
    const res = await excluir(loc.id);
    expect(res.statusCode).toBe(200);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('DISPONIVEL');
    expect((await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: loc.pagamentos[0]!.id } })).status).toBe('CANCELADO');
    const lista = await ctx.app.inject({ method: 'GET', url: '/api/v1/locacoes', headers: auth(base.adminToken) });
    expect(lista.json().data).toHaveLength(0);
    expect((await ctx.app.inject({ method: 'GET', url: `/api/v1/locacoes/${loc.id}`, headers: auth(base.adminToken) })).statusCode).toBe(404);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'LOCACAO_EXCLUIDA', entidadeId: loc.id } })).toBe(1);
  });

  it('recusa com a moto na rua', async () => {
    const { loc } = await abrirLocacao();
    await ctx.prisma.locacao.update({ where: { id: loc.id }, data: { status: 'ATIVA' } });
    const res = await excluir(loc.id);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('LOCACAO_EM_USO');
  });

  it('só ADMIN por padrão', async () => {
    const { loc } = await abrirLocacao();
    expect((await excluir(loc.id, base.tokenPara(Role.OPERACAO))).statusCode).toBe(403);
  });
});

describe('POST /clientes/:id/senha — senha definida pela equipe', () => {
  it('troca a senha, audita sem a senha e o cliente entra com a nova', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${base.cliente.id}/senha`, headers: auth(base.tokenPara(Role.ATENDIMENTO)), payload: { novaSenha: 'novaSenha123' } });
    expect(res.statusCode).toBe(200);
    const u = await ctx.prisma.user.findUniqueOrThrow({ where: { id: base.cliente.id } });
    expect(await bcrypt.compare('novaSenha123', u.senhaHash)).toBe(true);
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { acao: 'SENHA_CLIENTE_DEFINIDA', entidadeId: base.cliente.id } });
    expect(JSON.stringify(log)).not.toContain('novaSenha123');
  });

  it('recusa senha curta, usuário que não é cliente e perfil sem permissão', async () => {
    const curta = await ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${base.cliente.id}/senha`, headers: auth(base.adminToken), payload: { novaSenha: '123' } });
    expect(curta.statusCode).toBe(400);
    const equipe = await ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${base.admin.id}/senha`, headers: auth(base.adminToken), payload: { novaSenha: 'novaSenha123' } });
    expect(equipe.statusCode).toBe(404);
    const vistoriador = await ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${base.cliente.id}/senha`, headers: auth(base.tokenPara(Role.VISTORIADOR)), payload: { novaSenha: 'novaSenha123' } });
    expect(vistoriador.statusCode).toBe(403);
  });
});
