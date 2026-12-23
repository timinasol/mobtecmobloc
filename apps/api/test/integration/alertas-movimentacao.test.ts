import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, multipart, PNG_BUF, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  base = await seedBase(ctx);
});

const api = (method: 'GET' | 'POST', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

describe('alertas de movimentação no sino do painel', () => {
  it('cadastro pelo app e selfie para aprovar viram alertas, com link para a ficha', async () => {
    const emitidos: Array<{ tipo: string; link?: string | null; autorId?: string | null }> = [];
    const off = ctx.events.on('alerta.criado', (e) => emitidos.push(e));
    await ctx.prisma.tenant.update({ where: { id: base.tenant.id }, data: { configuracoes: { rastreadorOnlineHoras: 24, bateriaMinima: 20, kycAutomaticoApp: false } } });
    const cad = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/cadastro',
      payload: {
        tenantSlug: base.tenant.slug, nome: 'Bia Nova', email: 'bia@teste.com', cpf: '111.444.777-35', telefone: '34991114444', senha: 'senha-forte-1', dataNascimento: '1992-02-02',
        endereco: { cep: '38400-100', logradouro: 'Rua A', numero: '1', bairro: 'Centro', cidade: 'Uberlândia', uf: 'mg' }, aceiteTermos: true,
      },
    });
    expect(cad.statusCode, cad.body).toBe(201);
    const { token, user } = cad.json() as { token: string; user: { id: string } };
    const provaVida = { versao: 'web-1', desafios: ['PISCAR', 'SORRIR'], quadrosAnalisados: 14, duracaoMs: 7200, concluidaEm: new Date().toISOString() };
    const mp = multipart(PNG_BUF);
    await ctx.app.inject({ method: 'POST', url: `/api/v1/me/documentos?tipo=SELFIE&provaVida=${encodeURIComponent(JSON.stringify(provaVida))}`, headers: { ...auth(token), ...mp.headers }, payload: mp.payload });
    expect((await api('POST', '/me/kyc/enviar', token)).json()).toEqual({ statusKyc: 'EM_ANALISE' });
    off();

    expect(emitidos.map((e) => e.tipo)).toEqual(['CLIENTE_NOVO', 'KYC_PENDENTE']);
    expect(emitidos[1]).toMatchObject({ link: `/painel/clientes/${user.id}`, autorId: null });
    const lista = (await api('GET', '/alertas?resolvido=false', base.adminToken)).json();
    expect(lista.abertosPorTipo).toMatchObject({ CLIENTE_NOVO: 1, KYC_PENDENTE: 1 });
  });

  it('reserva no balcão avisa a equipe e marca quem fez (o painel dele não toca o som)', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const emitidos: Array<{ tipo: string; autorId?: string | null }> = [];
    const off = ctx.events.on('alerta.criado', (e) => emitidos.push(e));
    const r = await api('POST', '/reservas', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
    expect(r.statusCode, r.body).toBe(201);
    off();
    // tokenPara assina com o id do admin do seed: é ele o autor da ação.
    expect(emitidos).toEqual([expect.objectContaining({ tipo: 'RESERVA_NOVA', autorId: base.admin.id })]);
  });

  it('marcar como vistos fecha os informativos e mantém os que pedem ação', async () => {
    await ctx.prisma.alerta.createMany({
      data: [
        { tenantId: base.tenant.id, tipo: 'CLIENTE_NOVO', severidade: 'INFO', mensagem: 'Novo cliente' },
        { tenantId: base.tenant.id, tipo: 'PAGAMENTO_RECEBIDO', severidade: 'INFO', mensagem: 'Pago' },
        { tenantId: base.tenant.id, tipo: 'KYC_PENDENTE', severidade: 'ATENCAO', mensagem: 'Aprovar cadastro' },
      ],
    });
    const r = await api('POST', '/alertas/vistos', base.tokenPara(Role.ATENDIMENTO), {});
    expect(r.json()).toEqual({ vistos: 2 });
    expect(await ctx.prisma.alerta.count({ where: { resolvido: false } })).toBe(1);
    const kyc = await ctx.prisma.alerta.findFirstOrThrow({ where: { tipo: 'KYC_PENDENTE' } });
    expect((await api('POST', '/alertas/vistos', base.tokenPara(Role.ATENDIMENTO), { ids: [kyc.id] })).json()).toEqual({ vistos: 1 });
    expect((await api('POST', '/alertas/vistos', base.clienteToken, {})).statusCode).toBe(403);
  });

  it('"marcar todos como vistos" fecha os de todas as gravidades', async () => {
    await ctx.prisma.alerta.createMany({
      data: [
        { tenantId: base.tenant.id, tipo: 'CLIENTE_NOVO', severidade: 'INFO', mensagem: 'Novo cliente' },
        { tenantId: base.tenant.id, tipo: 'PAGAMENTO_INFORMADO', severidade: 'ATENCAO', mensagem: 'PIX para conferir' },
        { tenantId: base.tenant.id, tipo: 'MOVIMENTO_SEM_LOCACAO', severidade: 'CRITICO', mensagem: 'Moto andando' },
      ],
    });
    expect((await api('POST', '/alertas/vistos', base.tokenPara(Role.ATENDIMENTO), { todos: true })).json()).toEqual({ vistos: 3 });
    expect(await ctx.prisma.alerta.count({ where: { resolvido: false } })).toBe(0);
    expect((await api('POST', '/alertas/vistos', base.tokenPara(Role.ATENDIMENTO), { todos: true })).json()).toEqual({ vistos: 0 });
  });
});
