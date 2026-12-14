import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const SECRET = process.env.TRACKER_WEBHOOK_SECRET!;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
});

/** Payload no formato de encaminhamento do Traccar (`forward.json=true`). */
function traccarPayload(imei: string, fixTime: string, over: Record<string, unknown> = {}) {
  return {
    device: { id: 4242, uniqueId: imei, status: 'online' },
    position: {
      deviceId: 4242,
      fixTime,
      latitude: -18.9186,
      longitude: -48.2772,
      speed: 10, // nós → 18.5 km/h
      attributes: { ignition: true, batteryLevel: 77 },
      ...over,
    },
  };
}

const enviar = (body: unknown, headers: Record<string, string> = { 'x-tracker-secret': SECRET }) =>
  ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/tracker', headers, payload: body as object });

describe('POST /api/v1/webhooks/tracker', () => {
  it('recusa segredo ausente ou inválido', async () => {
    expect((await enviar({}, {})).statusCode).toBe(401);
    expect((await enviar({}, { 'x-tracker-secret': 'errado' })).statusCode).toBe(401);
  });

  it('aceita o segredo via query (?token=) para o forward.url do Traccar', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: `/api/v1/webhooks/tracker?token=${SECRET}`, payload: [] });
    expect(res.statusCode).toBe(200);
  });

  it('normaliza, grava o log e atualiza o último estado da moto', async () => {
    const moto = await criarMoto(ctx, base.tenant.id, { ultimaComunicacaoEm: null });
    const res = await enviar(traccarPayload(moto.imeiRastreador!, '2026-12-01T12:00:00.000Z'));
    expect(res.json()).toEqual({ recebidos: 1, processados: 1, duplicados: 0, ignorados: 0 });

    const m = await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } });
    expect(m).toMatchObject({ bateriaAtual: 77, ignicao: true, velocidadeKmh: 18.5, trackerDeviceId: 4242 });
    expect(Number(m.ultimaLat)).toBeCloseTo(-18.9186, 4);
    expect(m.ultimaComunicacaoEm?.toISOString()).toBe('2026-12-01T12:00:00.000Z');

    const [geo] = await ctx.prisma.$queryRaw<Array<{ temGeo: boolean }>>`
      SELECT "ultimaPosicaoGeo" IS NOT NULL AS "temGeo" FROM "motos" WHERE "id" = ${moto.id}`;
    expect(geo?.temGeo).toBe(true);

    const log = await ctx.prisma.logRastreamento.findFirstOrThrow({ where: { motoId: moto.id } });
    expect(log).toMatchObject({ imei: moto.imeiRastreador, tenantId: base.tenant.id, bateria: 77 });
  });

  it('é idempotente: a mesma posição (imei + fixTime) só é gravada uma vez', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const payload = traccarPayload(moto.imeiRastreador!, '2026-12-01T12:00:00.000Z');
    await enviar(payload);
    const segunda = await enviar(payload);
    expect(segunda.json()).toEqual({ recebidos: 1, processados: 0, duplicados: 1, ignorados: 0 });
    expect(await ctx.prisma.logRastreamento.count({ where: { motoId: moto.id } })).toBe(1);
  });

  it('pacote de status GT06 (mesma posição, com ignição/bateria) atualiza só esses atributos', async () => {
    const moto = await criarMoto(ctx, base.tenant.id, { ultimaComunicacaoEm: null, ignicao: null, bateriaAtual: null });
    const fix = '2026-12-01T12:00:00.000Z';
    // Posição comum do GT06: sem ignição nem bateria.
    await enviar(traccarPayload(moto.imeiRastreador!, fix, { attributes: { motion: false, sat: 15 } }));
    // Status reaproveita a última posição (mesmo fixTime) e traz ignição/bateria.
    const status = await enviar(traccarPayload(moto.imeiRastreador!, fix, { attributes: { ignition: false, batteryLevel: 64, charge: true, blocked: false } }));
    expect(status.json()).toEqual({ recebidos: 1, processados: 0, duplicados: 1, ignorados: 0 });
    const m = await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } });
    expect(m).toMatchObject({ ignicao: false, bateriaAtual: 64 });
    expect(await ctx.prisma.logRastreamento.count({ where: { motoId: moto.id } })).toBe(1);

    // Status atrasado (mais antigo que a última posição) não sobrescreve.
    await enviar(traccarPayload(moto.imeiRastreador!, '2026-12-01T12:05:00.000Z', { attributes: { motion: false } }));
    await enviar(traccarPayload(moto.imeiRastreador!, fix, { attributes: { ignition: true, batteryLevel: 10 } }));
    expect(await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).toMatchObject({ ignicao: false, bateriaAtual: 64 });
  });

  it('posição antiga (fora de ordem) é registrada no log mas não sobrescreve o estado atual', async () => {
    const moto = await criarMoto(ctx, base.tenant.id, { ultimaComunicacaoEm: null });
    await enviar(traccarPayload(moto.imeiRastreador!, '2026-12-01T12:05:00.000Z', { attributes: { batteryLevel: 60 } }));
    await enviar(traccarPayload(moto.imeiRastreador!, '2026-12-01T12:00:00.000Z', { attributes: { batteryLevel: 90 } }));

    const m = await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } });
    expect(m.bateriaAtual).toBe(60);
    expect(m.ultimaComunicacaoEm?.toISOString()).toBe('2026-12-01T12:05:00.000Z');
    expect(await ctx.prisma.logRastreamento.count({ where: { motoId: moto.id } })).toBe(2);
  });

  it('processa lote, ignora IMEI desconhecido e itens inválidos', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const res = await enviar([
      traccarPayload(moto.imeiRastreador!, '2026-12-01T12:00:00.000Z'),
      traccarPayload(moto.imeiRastreador!, '2026-12-01T12:00:30.000Z'),
      traccarPayload('999999999999999', '2026-12-01T12:00:00.000Z'),
      { lixo: true },
    ]);
    expect(res.json()).toEqual({ recebidos: 3, processados: 2, duplicados: 0, ignorados: 1 });
  });

  it('converte tensão (volts) em % quando não há batteryLevel', async () => {
    const moto = await criarMoto(ctx, base.tenant.id, { ultimaComunicacaoEm: null });
    await enviar(traccarPayload(moto.imeiRastreador!, '2026-12-01T13:00:00.000Z', { attributes: { power: 73.0 } }));
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bateriaAtual).toBe(50);
  });
});
