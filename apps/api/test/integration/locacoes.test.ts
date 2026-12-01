import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocacaoRepository } from '@/modules/locacoes/repository';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  vi.restoreAllMocks();
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
});

const abrir = (payload: Record<string, unknown>, token = base.adminToken) =>
  ctx.app.inject({ method: 'POST', url: '/api/v1/locacoes', headers: auth(token), payload });

describe('POST /api/v1/locacoes — abertura', () => {
  it('cria locação PENDENTE_ASSINATURA + pagamento PENDENTE e reserva a moto', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const dataInicio = '2026-12-01T10:00:00.000Z';
    const res = await abrir({ clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, dataInicio });

    expect(res.statusCode).toBe(201);
    const loc = res.json();
    expect(loc).toMatchObject({
      status: 'PENDENTE_ASSINATURA',
      statusPagamento: 'PENDENTE',
      valorCentavos: 24900,
      caucaoCentavos: 30000,
      dataInicio,
      dataFim: '2026-12-08T10:00:00.000Z',
    });
    expect(loc.pagamentos).toHaveLength(1);
    expect(loc.pagamentos[0]).toMatchObject({ status: 'PENDENTE', valorCentavos: 54900, metodo: 'PIX' });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('RESERVADA');
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'LOCACAO_ABERTA', entidadeId: loc.id } })).toBe(1);
  });

  it('é transacional: falha no meio desfaz tudo (moto continua DISPONIVEL)', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    vi.spyOn(LocacaoRepository.prototype, 'createPagamento').mockRejectedValueOnce(new Error('falha simulada'));

    const res = await abrir({ clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
    expect(res.statusCode).toBe(500);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('DISPONIVEL');
    expect(await ctx.prisma.locacao.count()).toBe(0);
    expect(await ctx.prisma.pagamento.count()).toBe(0);
    expect(await ctx.prisma.auditLog.count()).toBe(0);
  });

  it('aberturas concorrentes da mesma moto: apenas uma vence', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const payload = { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id };
    const resultados = await Promise.all([abrir(payload), abrir(payload), abrir(payload)]);
    const codigos = resultados.map((r) => r.statusCode).sort();
    expect(codigos.filter((c) => c === 201)).toHaveLength(1);
    expect(codigos.filter((c) => c !== 201).every((c) => c === 409 || c === 500)).toBe(true);
    expect(await ctx.prisma.locacao.count({ where: { motoId: moto.id } })).toBe(1);
    expect(await ctx.prisma.pagamento.count()).toBe(1);
  });

  it('recusa moto que não está DISPONIVEL', async () => {
    const moto = await criarMoto(ctx, base.tenant.id, { status: 'MANUTENCAO' });
    const res = await abrir({ clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('MOTO_INDISPONIVEL');
  });

  it('recusa moto sem rastreador ou com rastreador offline', async () => {
    const sem = await criarMoto(ctx, base.tenant.id, { imeiRastreador: null });
    expect((await abrir({ clienteId: base.cliente.id, motoId: sem.id, planoId: base.plano.id })).json().error.code).toBe('SEM_RASTREADOR');

    const offline = await criarMoto(ctx, base.tenant.id, { ultimaComunicacaoEm: new Date(Date.now() - 48 * 3600_000) });
    const res = await abrir({ clienteId: base.cliente.id, motoId: offline.id, planoId: base.plano.id });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('RASTREADOR_OFFLINE');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: offline.id } })).status).toBe('DISPONIVEL');
  });

  it('recusa cliente inativo ou usuário que não é cliente', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    await ctx.prisma.user.update({ where: { id: base.cliente.id }, data: { ativo: false } });
    expect((await abrir({ clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id })).json().error.code).toBe('CLIENTE_INATIVO');
    expect((await abrir({ clienteId: base.admin.id, motoId: moto.id, planoId: base.plano.id })).statusCode).toBe(404);
  });

  it('cliente não pode abrir locação pela API administrativa', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const res = await abrir({ clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id }, base.clienteToken);
    expect(res.statusCode).toBe(403);
  });
});

describe('consulta e renovação', () => {
  async function locacaoAtiva() {
    const moto = await criarMoto(ctx, base.tenant.id);
    const res = await abrir({ clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, dataInicio: new Date().toISOString() });
    const loc = res.json();
    await ctx.prisma.locacao.update({ where: { id: loc.id }, data: { status: 'ATIVA', statusPagamento: 'PAGO' } });
    return loc as { id: string; dataFim: string };
  }

  it('cliente só enxerga as próprias locações', async () => {
    const loc = await locacaoAtiva();
    const outroCliente = await ctx.prisma.user.create({
      data: { tenantId: base.tenant.id, nome: 'Outro', email: 'outro@teste.com', senhaHash: 'x', role: 'CLIENTE' },
    });
    const tokenOutro = ctx.app.jwt.sign({ sub: outroCliente.id, tenantId: base.tenant.id, role: 'CLIENTE', nome: 'Outro' });

    expect((await ctx.app.inject({ url: '/api/v1/locacoes', headers: auth(base.clienteToken) })).json().meta.total).toBe(1);
    expect((await ctx.app.inject({ url: '/api/v1/locacoes', headers: auth(tokenOutro) })).json().meta.total).toBe(0);
    expect((await ctx.app.inject({ url: `/api/v1/locacoes/${loc.id}`, headers: auth(tokenOutro) })).statusCode).toBe(404);
    expect((await ctx.app.inject({ url: `/api/v1/locacoes/${loc.id}`, headers: auth(base.adminToken) })).statusCode).toBe(200);
  });

  it('renova encadeando a locação de origem e criando novo pagamento', async () => {
    const origem = await locacaoAtiva();
    const res = await ctx.app.inject({ method: 'POST', url: `/api/v1/locacoes/${origem.id}/renovar`, headers: auth(base.adminToken), payload: {} });
    expect(res.statusCode).toBe(201);
    const nova = res.json();
    expect(nova).toMatchObject({ locacaoOrigemId: origem.id, status: 'PENDENTE_ASSINATURA', caucaoCentavos: 0 });
    expect(nova.dataInicio).toBe(origem.dataFim); // começa no vencimento da anterior
    expect(nova.pagamentos[0]).toMatchObject({ valorCentavos: 24900, status: 'PENDENTE' });

    const repetida = await ctx.app.inject({ method: 'POST', url: `/api/v1/locacoes/${origem.id}/renovar`, headers: auth(base.adminToken), payload: {} });
    expect(repetida.statusCode).toBe(409);
    expect(repetida.json().error.code).toBe('RENOVACAO_EXISTENTE');
  });

  it('não renova locação pendente de assinatura', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const loc = (await abrir({ clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id })).json();
    const res = await ctx.app.inject({ method: 'POST', url: `/api/v1/locacoes/${loc.id}/renovar`, headers: auth(base.adminToken), payload: {} });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('LOCACAO_NAO_RENOVAVEL');
  });
});
