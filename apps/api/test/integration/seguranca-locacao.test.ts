import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pino from 'pino';
import { TarefasAgendadas } from '@/jobs/tarefas';
import { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
let tarefas: TarefasAgendadas;
const MIN = 60_000;

beforeAll(async () => {
  ctx = await createTestContext();
  const log = pino({ level: 'silent' });
  const bloqueio = new BloqueioService(ctx.prisma, ctx.tracker, log, { blockMaxSpeedKmh: 5, notifier: ctx.app.notifier, events: ctx.events });
  tarefas = new TarefasAgendadas({ prisma: ctx.prisma, notifier: ctx.app.notifier, bloqueio, events: ctx.events, log });
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  ctx.enviados.length = 0;
  base = await seedBase(ctx);
});

/** Locação paga e ATIVA que termina em `fimEmMs` (negativo = já passou). */
async function locacao(fimEmMs: number) {
  const moto = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
  const loc = await ctx.prisma.locacao.create({
    data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, valorCentavos: 3000, dataInicio: new Date(Date.now() - 86_400_000), dataFim: new Date(Date.now() + fimEmMs), status: 'ATIVA', statusPagamento: 'PAGO' },
  });
  return { moto, loc };
}
const parada = (imei: string) => ctx.tracker.setTelemetry(imei, { speedKmh: 0, ignition: false });
const andando = (imei: string) => ctx.tracker.setTelemetry(imei, { speedKmh: 38, ignition: true });

describe('aviso antes do fim', () => {
  it('avisa uma vez por push e WhatsApp quando faltam 20 minutos ou menos', async () => {
    await locacao(15 * MIN);
    await locacao(3 * 3_600_000); // longe do fim: sem aviso
    expect((await tarefas.segurancaLocacoes()).avisos).toBe(1);
    expect((await tarefas.segurancaLocacoes()).avisos).toBe(0);
    const avisos = ctx.enviados.filter((e) => e.titulo.startsWith('Sua locação termina às'));
    expect(avisos.map((e) => e.canal).sort()).toEqual(['PUSH', 'WHATSAPP']);
  });

  it('não avisa quem já renovou e pagou', async () => {
    const { loc, moto } = await locacao(10 * MIN);
    await ctx.prisma.locacao.create({ data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, valorCentavos: 3000, dataInicio: loc.dataFim, dataFim: new Date(loc.dataFim.getTime() + 86_400_000), status: 'ATIVA', statusPagamento: 'PAGO', locacaoOrigemId: loc.id } });
    expect((await tarefas.segurancaLocacoes()).avisos).toBe(0);
  });
});

describe('bloqueio ao vencer', () => {
  it('moto parada: vence, bloqueia e alerta a central', async () => {
    const { loc, moto } = await locacao(-MIN);
    parada(moto.imeiRastreador!);
    expect(await tarefas.segurancaLocacoes()).toMatchObject({ venceu: 1, bloqueiosSolicitados: 1, bloqueiosAgendados: 0 });
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: loc.id } })).status).toBe('VENCIDA');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(true);
    expect(ctx.tracker.comandosEnviados).toEqual([expect.objectContaining({ block: true })]);
    expect(await ctx.prisma.alerta.count({ where: { tipo: 'LOCACAO_VENCIDA', resolvido: false } })).toBe(1);
    // Rodar de novo não manda outro comando.
    await tarefas.segurancaLocacoes();
    expect(ctx.tracker.comandosEnviados).toHaveLength(1);
  });

  it('moto em movimento: nunca bloqueia andando, agenda e bloqueia quando parar', async () => {
    const { moto } = await locacao(-MIN);
    andando(moto.imeiRastreador!);
    expect(await tarefas.segurancaLocacoes()).toMatchObject({ bloqueiosAgendados: 1 });
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
    expect(await ctx.prisma.alerta.count({ where: { tipo: 'BLOQUEIO_PENDENTE', resolvido: false } })).toBe(1);
    await tarefas.segurancaLocacoes(); // continua agendado, sem novo comando
    await tarefas.reprocessarBloqueiosAgendados();
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
    parada(moto.imeiRastreador!);
    expect(await tarefas.reprocessarBloqueiosAgendados()).toMatchObject({ enviados: 1 });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(true);
  });

  it('respeita a tolerância e a opção de desligar', async () => {
    const { moto } = await locacao(-5 * MIN);
    parada(moto.imeiRastreador!);
    await ctx.prisma.tenant.update({ where: { id: base.tenant.id }, data: { configuracoes: { toleranciaVencimentoMinutos: 30 } } });
    expect(await tarefas.segurancaLocacoes()).toMatchObject({ venceu: 1, bloqueiosSolicitados: 0 });
    await ctx.prisma.tenant.update({ where: { id: base.tenant.id }, data: { configuracoes: { bloqueioAoVencer: false } } });
    expect(await tarefas.segurancaLocacoes()).toMatchObject({ bloqueiosSolicitados: 0 });
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
  });
});

describe('renovação só vale com pagamento confirmado', () => {
  it('renovação sem pagamento não evita o bloqueio; pagar desbloqueia e encerra a anterior', async () => {
    const { loc, moto } = await locacao(-MIN);
    const renovacao = await ctx.prisma.locacao.create({
      data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id, valorCentavos: 3000, dataInicio: loc.dataFim, dataFim: new Date(loc.dataFim.getTime() + 86_400_000), status: 'PENDENTE_PAGAMENTO', statusPagamento: 'PENDENTE', locacaoOrigemId: loc.id },
    });
    const pag = await ctx.prisma.pagamento.create({ data: { tenantId: base.tenant.id, locacaoId: renovacao.id, tipo: 'RENOVACAO', valorCentavos: 3000, vencimento: new Date(Date.now() + 3_600_000), metodo: 'PIX' } });
    parada(moto.imeiRastreador!);
    await tarefas.segurancaLocacoes();
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: loc.id } })).status).toBe('VENCIDA');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(true);

    const baixa = await ctx.app.inject({ method: 'POST', url: `/api/v1/pagamentos/${pag.id}/baixa-manual`, headers: auth(base.adminToken), payload: { metodo: 'DINHEIRO', observacao: 'Pago no balcão' } });
    expect(baixa.statusCode).toBe(200);
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: renovacao.id } })).status).toBe('ATIVA');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(false);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'RENOVACAO_ATIVADA', entidadeId: renovacao.id } })).toBe(1);

    await tarefas.segurancaLocacoes();
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: loc.id } })).status).toBe('ENCERRADA');
    expect(await ctx.prisma.alerta.count({ where: { tipo: 'LOCACAO_VENCIDA', resolvido: false } })).toBe(0);
  });

  it('bloqueio manual não é desfeito pela renovação', async () => {
    const { loc, moto } = await locacao(-MIN);
    parada(moto.imeiRastreador!);
    await tarefas.segurancaLocacoes();
    // Equipe bloqueia manualmente por outro motivo depois do bloqueio automático.
    await ctx.prisma.comandoRastreador.create({ data: { tenantId: base.tenant.id, motoId: moto.id, imei: moto.imeiRastreador!, tipo: 'BLOQUEIO', origem: 'USUARIO', motivo: 'Suspeita de fraude', status: 'ENVIADO' } });
    await ctx.prisma.locacao.update({ where: { id: loc.id }, data: { status: 'ENCERRADA' } });
    await tarefas.segurancaLocacoes();
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(true);
  });

  it('moto devolvida depois de vencer é desbloqueada', async () => {
    const { loc, moto } = await locacao(-MIN);
    parada(moto.imeiRastreador!);
    await tarefas.segurancaLocacoes();
    await ctx.prisma.locacao.update({ where: { id: loc.id }, data: { status: 'ENCERRADA' } });
    expect(await tarefas.segurancaLocacoes()).toMatchObject({ desbloqueios: 1 });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(false);
  });
});

describe('rastreio de devolução', () => {
  async function comPonto(fimEmMs: number, posKm: number) {
    const { loc, moto } = await locacao(fimEmMs);
    const ponto = await ctx.prisma.pontoRetirada.create({ data: { tenantId: base.tenant.id, nome: 'Loja Centro', endereco: 'Av. Afonso Pena, 100', lat: -18.9186, lng: -48.2772 } });
    await ctx.prisma.moto.update({ where: { id: moto.id }, data: { pontoRetiradaId: ponto.id, ultimaLat: -18.9186 + posKm * 0.009, ultimaLng: -48.2772, velocidadeKmh: 30, ignicao: true, ultimaComunicacaoEm: new Date() } });
    return { loc, moto };
  }

  it('lista vencidas e terminando com distância, chegada estimada e prioridade', async () => {
    const longe = await comPonto(10 * MIN, 15); // não chega a tempo
    const perto = await comPonto(2 * 3_600_000, 1);
    await locacao(3 * 86_400_000); // fora da janela de 24 h
    const r = await ctx.app.inject({ method: 'GET', url: '/api/v1/rastreamento/devolucoes', headers: auth(base.tokenPara('OPERACAO')) });
    expect(r.statusCode).toBe(200);
    const itens = r.json() as Array<{ locacaoId: string; situacao: string; deveAtrasar: boolean; etaMin: number; distanciaM: number; ponto: { nome: string } }>;
    expect(itens.map((i) => i.locacaoId)).toEqual([longe.loc.id, perto.loc.id]);
    expect(itens[0]).toMatchObject({ deveAtrasar: true, ponto: { nome: 'Loja Centro' } });
    expect(itens[1]!.distanciaM).toBeGreaterThan(900);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/rastreamento/devolucoes', headers: auth(base.clienteToken) })).statusCode).toBe(403);
  });

  it('avisa a equipe uma vez quando a moto chega ao ponto', async () => {
    const { MonitorService } = await import('@/modules/geofences/monitor.service');
    const log = pino({ level: 'silent' });
    const monitor = new MonitorService(ctx.prisma, new BloqueioService(ctx.prisma, ctx.tracker, log, { blockMaxSpeedKmh: 5 }), ctx.app.notifier, ctx.events, log);
    const { moto } = await comPonto(10 * MIN, 0);
    const pos = { tenantId: base.tenant.id, motoId: moto.id, lat: -18.9187, lng: -48.2772, speedKmh: 0, bateria: 80, fixTime: new Date() };
    const opts = { raioMetros: 150, janelaMinutos: 60 };
    expect(await monitor.verificarDevolucao({ ...pos, lat: -18.95 }, opts)).toBeNull(); // longe
    expect(await monitor.verificarDevolucao(pos, opts)).not.toBeNull();
    expect(await monitor.verificarDevolucao(pos, opts)).toBeNull(); // sem repetir
    expect(await ctx.prisma.alerta.count({ where: { tipo: 'DEVOLUCAO_NO_PONTO' } })).toBe(1);
    expect(ctx.enviados.some((e) => e.titulo === 'Você chegou em Loja Centro')).toBe(true);
  });
});
