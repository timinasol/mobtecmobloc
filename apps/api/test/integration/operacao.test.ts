import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, uploadFoto, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  base = await seedBase(ctx);
});

const api = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

describe('manutenção', () => {
  it('abrir OS leva a moto para MANUTENCAO e concluir devolve a DISPONIVEL', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const os = await api('POST', '/manutencoes', base.adminToken, { motoId: moto.id, tipo: 'PREVENTIVA', descricao: 'Revisão 1.000 km' });
    expect(os.statusCode).toBe(201);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('MANUTENCAO');
    // Moto em manutenção não pode ser locada.
    expect((await api('POST', '/locacoes', base.adminToken, { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id })).json().error.code).toBe('MOTO_INDISPONIVEL');
    const fim = await api('PATCH', `/manutencoes/${os.json().id}`, base.adminToken, { status: 'CONCLUIDA', custoCentavos: 18000, proximaKm: 2000 });
    expect(fim.json()).toMatchObject({ status: 'CONCLUIDA', custoCentavos: 18000 });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('DISPONIVEL');
  });
});

describe('reservas', () => {
  it('reserva pelo app → pagamento → converter em locação já paga', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const r = await api('POST', '/me/reservas', base.clienteToken, { motoId: moto.id, planoId: base.plano.id });
    expect(r.statusCode).toBe(201);
    expect((await api('POST', '/me/reservas', base.clienteToken, { motoId: moto.id, planoId: base.plano.id })).json().error.code).toBe('RESERVA_EXISTENTE');
    await api('POST', `/pagamentos/${r.json().pagamento.id}/cobrar`, base.clienteToken, { metodo: 'CARTAO', cardToken: 'tok_ok' });
    expect((await ctx.prisma.reserva.findUniqueOrThrow({ where: { id: r.json().id } })).status).toBe('CONFIRMADA');
    const loc = await api('POST', `/reservas/${r.json().id}/converter`, base.adminToken);
    expect(loc.statusCode).toBe(201);
    expect(loc.json()).toMatchObject({ status: 'PENDENTE_ASSINATURA', statusPagamento: 'PAGO' });
    expect(await ctx.prisma.pagamento.count({ where: { locacaoId: loc.json().id } })).toBe(1);
    expect((await ctx.prisma.reserva.findUniqueOrThrow({ where: { id: r.json().id } })).status).toBe('CONVERTIDA');
  });

  it('minha moto mostra a reserva em andamento com o local de retirada', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const ponto = await ctx.prisma.pontoRetirada.create({ data: { tenantId: base.tenant.id, nome: 'Loja Centro', endereco: 'Av. Afonso Pena, 100', lat: -18.918, lng: -48.277, horario: '8h às 18h' } });
    await ctx.prisma.moto.update({ where: { id: moto.id }, data: { pontoRetiradaId: ponto.id } });
    expect((await api('GET', '/me/locacao-atual', base.clienteToken)).json()).toEqual({ locacao: null, reserva: null });
    const r = await api('POST', '/me/reservas', base.clienteToken, { motoId: moto.id, planoId: base.plano.id });
    const atual = (await api('GET', '/me/locacao-atual', base.clienteToken)).json();
    expect(atual.reserva).toMatchObject({ id: r.json().id, status: 'AGUARDANDO_PAGAMENTO', plano: { nome: base.plano.nome }, moto: { cor: moto.cor, pontoRetirada: { nome: 'Loja Centro', horario: '8h às 18h' } } });
    expect(atual.reserva.pagamentos).toHaveLength(1);
    expect(atual.reserva.moto).not.toHaveProperty('imeiRastreador');
  });

  it('cancelar reserva não paga tira a cobrança do financeiro e audita o motivo', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const r = await api('POST', '/reservas', base.adminToken, { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
    expect(r.statusCode).toBe(201);
    const pagamentoId = r.json().pagamento.id as string;
    expect((await api('GET', '/pagamentos', base.adminToken)).json().data.map((p: { id: string }) => p.id)).toContain(pagamentoId);

    expect((await api('POST', `/reservas/${r.json().id}/cancelar`, base.adminToken, { motivo: 'Cliente desistiu' })).statusCode).toBe(200);
    expect((await ctx.prisma.reserva.findUniqueOrThrow({ where: { id: r.json().id } })).status).toBe('CANCELADA');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('DISPONIVEL');
    expect(await ctx.prisma.pagamento.count({ where: { id: pagamentoId } })).toBe(0);
    expect((await api('GET', '/pagamentos', base.adminToken)).json().data.map((p: { id: string }) => p.id)).not.toContain(pagamentoId);
    expect((await api('GET', '/me/pagamentos', base.clienteToken)).json()).toHaveLength(0);
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { acao: 'RESERVA_CANCELADA', entidadeId: r.json().id } });
    expect(audit.depois).toMatchObject({ motivo: 'Cliente desistiu', cobrancasRemovidas: [{ id: pagamentoId }] });
  });

  it('cancelar reserva paga mantém o pagamento para estorno', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const r = await api('POST', '/me/reservas', base.clienteToken, { motoId: moto.id, planoId: base.plano.id });
    await api('POST', `/pagamentos/${r.json().pagamento.id}/cobrar`, base.clienteToken, { metodo: 'CARTAO', cardToken: 'tok_ok' });
    const c = await api('POST', `/reservas/${r.json().id}/cancelar`, base.adminToken, { motivo: 'Moto com defeito' });
    expect(c.json()).toMatchObject({ ok: true, pagamentoAEstornar: r.json().pagamento.id });
    expect((await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: r.json().pagamento.id } })).status).toBe('PAGO');
  });

  it('estoque do app não expõe IMEI nem chassi', async () => {
    await criarMoto(ctx, base.tenant.id);
    const estoque = (await api('GET', '/me/motos-disponiveis', base.clienteToken)).json();
    expect(estoque).toHaveLength(1);
    expect(estoque[0]).not.toHaveProperty('imeiRastreador');
    expect(estoque[0]).not.toHaveProperty('chassi');
  });
});

describe('atendimento', () => {
  it('chamado urgente gera alerta e entra na fila; chat cliente ↔ central', async () => {
    const moto = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    await ctx.prisma.locacao.create({ data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, valorCentavos: 1, dataInicio: new Date(), dataFim: new Date(Date.now() + 86_400_000), status: 'ATIVA' } });
    const foto = await uploadFoto(ctx, base.clienteToken, 'chamados');
    const c = await api('POST', '/me/chamados', base.clienteToken, { categoria: 'ACIDENTE', descricao: 'Colisão leve na av. Rondon', fotos: [{ storageKey: foto }], lat: -18.91, lng: -48.27 });
    expect(c.statusCode).toBe(201);
    expect(c.json().motoId).toBe(moto.id);
    expect(await ctx.prisma.alerta.count({ where: { tipo: 'VIOLACAO', severidade: 'CRITICO' } })).toBe(1);
    const fila = (await api('GET', '/atendimento/chamados', base.tokenPara(Role.ATENDIMENTO))).json();
    expect(fila.data[0].id).toBe(c.json().id);
    await api('PATCH', `/atendimento/chamados/${c.json().id}`, base.tokenPara(Role.ATENDIMENTO), { status: 'RESOLVIDO', resposta: 'Guincho enviado' });

    const recebidas: unknown[] = [];
    const off = ctx.events.on('chat.mensagem', (e) => recebidas.push(e));
    await api('POST', '/me/chat', base.clienteToken, { texto: 'Olá, preciso de ajuda' });
    await api('POST', `/atendimento/conversas/${base.cliente.id}/mensagens`, base.tokenPara(Role.ATENDIMENTO), { texto: 'Olá! Como posso ajudar?' });
    off();
    expect(recebidas).toHaveLength(2);
    const conversas = (await api('GET', '/atendimento/conversas', base.tokenPara(Role.ATENDIMENTO))).json();
    expect(conversas[0]).toMatchObject({ cliente: { id: base.cliente.id } });
    expect((await api('GET', '/me/chat', base.clienteToken)).json()).toHaveLength(2);
  });

  it('cliente não envia arquivo para pasta de vistoria', async () => {
    await expect(uploadFoto(ctx, base.clienteToken, 'vistorias')).rejects.toThrow(/Clientes só podem/);
  });
});

describe('gestão e relatórios', () => {
  it('dashboard e relatório CSV', async () => {
    await criarMoto(ctx, base.tenant.id);
    await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    const kpis = (await api('GET', '/dashboard/kpis', base.adminToken)).json();
    expect(kpis.frota).toMatchObject({ total: 2, porStatus: { DISPONIVEL: 1, LOCADA: 1 } });
    expect(kpis.ocupacaoPercentual).toBe(50);
    const csv = await api('GET', '/relatorios/ocupacao?formato=csv', base.adminToken);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body).toContain('modelo;motos;locacoes');
  });

  it('usuários internos (RBAC) e configurações auditadas', async () => {
    const u = await api('POST', '/usuarios', base.adminToken, { nome: 'Vistoriador', email: 'vist@teste.com', senha: 'senha-forte', role: 'VISTORIADOR' });
    expect(u.statusCode).toBe(201);
    expect((await api('POST', '/usuarios', base.tokenPara(Role.FINANCEIRO), { nome: 'Novo Admin', email: 'x@teste.com', senha: 'senha-forte', role: 'ADMIN' })).statusCode).toBe(403);
    expect((await api('POST', '/usuarios', base.adminToken, { nome: 'Super', email: 'x2@teste.com', senha: 'senha-forte', role: 'SUPER_ADMIN' })).statusCode).toBe(403);
    const cfg = await api('PATCH', '/admin/configuracoes', base.adminToken, { toleranciaHoras: 48, bateriaMinima: 15 });
    expect(cfg.json()).toMatchObject({ toleranciaHoras: 48, bateriaMinima: 15 });
    const trilha = (await api('GET', '/admin/auditoria?acao=configuracoes', base.adminToken)).json();
    expect(trilha.data[0]).toMatchObject({ acao: 'CONFIGURACOES_ALTERADAS', antes: expect.objectContaining({ toleranciaHoras: 24 }) });
  });

  it('LGPD: exportação e anonimização', async () => {
    const exp = await api('GET', '/me/lgpd/exportar', base.clienteToken);
    expect(exp.json().titular).toMatchObject({ email: base.cliente.email });
    const del = await api('DELETE', '/me', base.clienteToken, { confirmar: true });
    expect(del.statusCode).toBe(200);
    const u = await ctx.prisma.user.findUniqueOrThrow({ where: { id: base.cliente.id } });
    expect(u).toMatchObject({ nome: 'Titular anonimizado', cpf: null, ativo: false });
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'LGPD_ANONIMIZACAO' } })).toBe(1);
  });

  it('isolamento de tenant nos módulos novos', async () => {
    const outro = await seedBase(ctx, 'Outra');
    const area = { type: 'Polygon', coordinates: [[[-48.29, -18.93], [-48.26, -18.93], [-48.26, -18.9], [-48.29, -18.93]]] };
    await api('POST', '/geofences', outro.adminToken, { nome: 'Deles', tipo: 'PERMITIDA', geojson: area });
    await api('POST', '/pontos', outro.adminToken, { nome: 'Pátio deles', endereco: 'Rua A, 1', lat: -18.9, lng: -48.2 });
    expect((await api('GET', '/geofences', base.adminToken)).json()).toHaveLength(0);
    expect((await api('GET', '/pontos', base.adminToken)).json()).toHaveLength(0);
    expect((await api('GET', `/clientes/${outro.cliente.id}`, base.adminToken)).statusCode).toBe(404);
    expect((await api('GET', '/planos', base.clienteToken)).json()).toHaveLength(1);
  });

  it('OpenAPI documenta os módulos de todas as fases', async () => {
    const spec = (await ctx.app.inject({ url: '/docs/json' })).json();
    const paths = Object.keys(spec.paths);
    expect(paths.length).toBeGreaterThan(90);
    for (const p of ['/api/v1/auth/cadastro', '/api/v1/pagamentos/{id}/cobrar', '/api/v1/webhooks/pagamentos', '/api/v1/me/contratos/{id}/assinar', '/api/v1/vistorias/', '/api/v1/geofences/', '/api/v1/dashboard/kpis']) {
      expect(paths).toContain(p);
    }
  });
});
