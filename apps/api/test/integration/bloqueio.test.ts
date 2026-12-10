import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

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

const bloquear = (id: string, bloquear = true) =>
  ctx.app.inject({
    method: 'POST',
    url: `/api/v1/motos/${id}/bloqueio`,
    headers: auth(base.adminToken),
    payload: { bloquear, motivo: 'Inadimplência' },
  });

describe('POST /api/v1/motos/:id/bloqueio — trava de velocidade', () => {
  it('NÃO envia bloqueio com a moto em movimento: 409 + comando AGENDADO + auditoria', async () => {
    const m = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    ctx.tracker.setTelemetry(m.imeiRastreador!, { speedKmh: 32, ignition: true });

    const res = await bloquear(m.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'BLOQUEIO_INSEGURO', details: { motivo: 'EM_MOVIMENTO', velocidadeKmh: 32 } });
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);

    const cmd = await ctx.prisma.comandoRastreador.findFirstOrThrow({ where: { motoId: m.id } });
    expect(cmd).toMatchObject({ tipo: 'BLOQUEIO', origem: 'USUARIO', status: 'AGENDADO', usuarioId: base.admin.id });
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'MOTO_BLOQUEIO_NEGADO_TRAVA' } })).toBe(1);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: m.id } })).bloqueada).toBe(false);
  });

  it('bloqueia abaixo de 5 km/h: comando ENVIADO, moto BLOQUEADA e auditoria', async () => {
    const m = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    ctx.tracker.setTelemetry(m.imeiRastreador!, { speedKmh: 3, ignition: true });

    const res = await bloquear(m.id);
    expect(res.statusCode).toBe(200);
    expect(res.json().moto).toMatchObject({ bloqueada: true, status: 'BLOQUEADA' });
    expect(res.json().comando).toMatchObject({ tipo: 'BLOQUEIO', status: 'ENVIADO' });
    expect(ctx.tracker.comandosEnviados).toEqual([expect.objectContaining({ imei: m.imeiRastreador, block: true })]);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'MOTO_BLOQUEIO', entidadeId: m.id } })).toBe(1);
  });

  it('bloqueia com ignição desligada mesmo com leitura de velocidade', async () => {
    const m = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    ctx.tracker.setTelemetry(m.imeiRastreador!, { speedKmh: 9, ignition: false });
    expect((await bloquear(m.id)).statusCode).toBe(200);
  });

  it('desbloqueio é sempre permitido e devolve a moto ao status anterior', async () => {
    const m = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    ctx.tracker.setTelemetry(m.imeiRastreador!, { speedKmh: 0, ignition: false });
    await bloquear(m.id);
    ctx.tracker.setTelemetry(m.imeiRastreador!, { speedKmh: 40, ignition: true });

    const res = await bloquear(m.id, false);
    expect(res.statusCode).toBe(200);
    // Sem locação ATIVA/VENCIDA cadastrada, volta para DISPONIVEL.
    expect(res.json().moto).toMatchObject({ bloqueada: false, status: 'DISPONIVEL' });
    expect(res.json().comando).toMatchObject({ tipo: 'DESBLOQUEIO', status: 'ENVIADO' });
  });

  it('rastreador offline: não envia (a última posição pode estar velha), agenda e alerta', async () => {
    const m = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    ctx.tracker.setTelemetry(m.imeiRastreador!, { speedKmh: 0, ignition: false });
    ctx.tracker.setOffline(m.imeiRastreador!);
    const res = await bloquear(m.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'BLOQUEIO_INSEGURO', details: { motivo: 'TELEMETRIA_INDISPONIVEL' } });
    expect((await ctx.prisma.comandoRastreador.findFirstOrThrow({ where: { motoId: m.id } })).status).toBe('AGENDADO');
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
  });

  it('registra FALHOU quando o rastreador não confirma o comando', async () => {
    const m = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    ctx.tracker.setTelemetry(m.imeiRastreador!, { speedKmh: 0, ignition: false, online: true });
    ctx.tracker.setOffline(m.imeiRastreador!);
    const res = await bloquear(m.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('COMANDO_FALHOU');
    expect((await ctx.prisma.comandoRastreador.findFirstOrThrow({ where: { motoId: m.id } })).status).toBe('FALHOU');
  });

  it('exige motivo e rastreador vinculado', async () => {
    const m = await criarMoto(ctx, base.tenant.id, { imeiRastreador: null });
    const semMotivo = await ctx.app.inject({ method: 'POST', url: `/api/v1/motos/${m.id}/bloqueio`, headers: auth(base.adminToken), payload: { bloquear: true, motivo: '' } });
    expect(semMotivo.statusCode).toBe(400);
    const semRastreador = await bloquear(m.id);
    expect(semRastreador.statusCode).toBe(422);
    expect(semRastreador.json().error.code).toBe('SEM_RASTREADOR');
  });
});
