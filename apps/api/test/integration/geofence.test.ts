import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const SECRET = process.env.TRACKER_WEBHOOK_SECRET!;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  base = await seedBase(ctx);
});

// Quadrado ~2 km em torno do centro de Uberlândia.
const AREA = { type: 'Polygon', coordinates: [[[-48.29, -18.93], [-48.26, -18.93], [-48.26, -18.90], [-48.29, -18.90], [-48.29, -18.93]]] };
let seq = 0;
// Posições sempre mais novas que a última comunicação da moto (senão entram só no histórico).
const T0 = Date.now() + 60_000;
function posicao(imei: string, lat: number, lng: number, extra: Record<string, unknown> = {}) {
  seq++;
  return {
    device: { id: 1, uniqueId: imei, status: 'online' },
    position: { deviceId: 1, fixTime: new Date(T0 + seq * 1000).toISOString(), latitude: lat, longitude: lng, speed: 0, attributes: { ignition: true, batteryLevel: 80 }, ...extra },
  };
}
const enviar = (body: unknown) => ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/tracker', headers: { 'x-tracker-secret': SECRET }, payload: body as object });

async function locar(motoId: string) {
  await ctx.prisma.moto.update({ where: { id: motoId }, data: { status: 'LOCADA' } });
  await ctx.prisma.locacao.create({ data: { tenantId: base.tenant.id, clienteId: base.cliente.id, motoId, planoId: base.plano.id, valorCentavos: 1, dataInicio: new Date(), dataFim: new Date(Date.now() + 86_400_000), status: 'ATIVA' } });
}

describe('cercas virtuais', () => {
  it('valida o polígono (fechado) e lista como GeoJSON', async () => {
    const aberto = { type: 'Polygon', coordinates: [[[-48.29, -18.93], [-48.26, -18.93], [-48.26, -18.9], [-48.29, -18.9]]] };
    expect((await ctx.app.inject({ method: 'POST', url: '/api/v1/geofences', headers: auth(base.adminToken), payload: { nome: 'x', tipo: 'PERMITIDA', geojson: aberto } })).statusCode).toBe(400);
    const ok = await ctx.app.inject({ method: 'POST', url: '/api/v1/geofences', headers: auth(base.adminToken), payload: { nome: 'Área urbana', tipo: 'PERMITIDA', acao: 'ALERTA', geojson: AREA } });
    expect(ok.statusCode).toBe(201);
    expect((await ctx.app.inject({ url: '/api/v1/geofences', headers: auth(base.adminToken) })).json()[0].geojson).toEqual(AREA);
  });

  it('saída da área permitida gera evento, alerta e push; com ação BLOQUEIO, bloqueia (moto parada)', async () => {
    await ctx.app.inject({ method: 'POST', url: '/api/v1/geofences', headers: auth(base.adminToken), payload: { nome: 'Área urbana', tipo: 'PERMITIDA', acao: 'BLOQUEIO', geojson: AREA } });
    const moto = await criarMoto(ctx, base.tenant.id);
    await locar(moto.id);
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 0, ignition: false });

    await enviar(posicao(moto.imeiRastreador!, -18.915, -48.275)); // dentro (1ª leitura: só estado)
    expect(await ctx.prisma.eventoGeofence.count()).toBe(0);
    await enviar(posicao(moto.imeiRastreador!, -18.95, -48.275)); // fora → SAIDA
    expect(await ctx.prisma.eventoGeofence.findFirst()).toMatchObject({ tipo: 'SAIDA' });
    expect(await ctx.prisma.alerta.count({ where: { tipo: 'SAIDA_CERCA', severidade: 'CRITICO' } })).toBe(1);
    expect(ctx.enviados.some((e) => e.titulo.includes('área de circulação'))).toBe(true);
    const m = await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } });
    expect(m.bloqueada).toBe(true);
    expect(await ctx.prisma.comandoRastreador.findFirst({ where: { motoId: moto.id } })).toMatchObject({ origem: 'SISTEMA', status: 'ENVIADO' });

    await enviar(posicao(moto.imeiRastreador!, -18.916, -48.276)); // volta → ENTRADA (sem alerta)
    expect(await ctx.prisma.eventoGeofence.count({ where: { tipo: 'ENTRADA' } })).toBe(1);
  });

  it('entrada em área proibida com moto em movimento → bloqueio AGENDADO', async () => {
    await ctx.app.inject({ method: 'POST', url: '/api/v1/geofences', headers: auth(base.adminToken), payload: { nome: 'Rodovia', tipo: 'PROIBIDA', acao: 'BLOQUEIO', geojson: AREA } });
    const moto = await criarMoto(ctx, base.tenant.id);
    await locar(moto.id);
    ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 50, ignition: true });
    await enviar(posicao(moto.imeiRastreador!, -18.95, -48.275));
    await enviar(posicao(moto.imeiRastreador!, -18.915, -48.275));
    expect(await ctx.prisma.alerta.count({ where: { tipo: 'ENTRADA_AREA_PROIBIDA' } })).toBe(1);
    expect(await ctx.prisma.comandoRastreador.findFirst({ where: { motoId: moto.id } })).toMatchObject({ status: 'AGENDADO' });
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).bloqueada).toBe(false);
  });
});

describe('monitoramento por posição', () => {
  it('bateria baixa: alerta deduplicado + push ao locatário', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    await locar(moto.id);
    await enviar(posicao(moto.imeiRastreador!, -18.91, -48.27, { attributes: { batteryLevel: 15 } }));
    await enviar(posicao(moto.imeiRastreador!, -18.91, -48.27, { attributes: { batteryLevel: 14 } }));
    expect(await ctx.prisma.alerta.count({ where: { tipo: 'BATERIA_BAIXA' } })).toBe(1);
    expect(ctx.enviados.filter((e) => e.titulo.includes('Bateria'))).toHaveLength(1);
  });

  it('moto disponível em movimento → MOVIMENTO_SEM_LOCACAO; bloqueada em movimento → violação', async () => {
    const livre = await criarMoto(ctx, base.tenant.id);
    await enviar(posicao(livre.imeiRastreador!, -18.91, -48.27, { speed: 20 }));
    expect(await ctx.prisma.alerta.count({ where: { motoId: livre.id, tipo: 'MOVIMENTO_SEM_LOCACAO' } })).toBe(1);

    const bloqueada = await criarMoto(ctx, base.tenant.id, { status: 'LOCADA' });
    await ctx.prisma.moto.update({ where: { id: bloqueada.id }, data: { bloqueada: true, status: 'BLOQUEADA' } });
    await enviar(posicao(bloqueada.imeiRastreador!, -18.91, -48.27, { speed: 20 }));
    expect(await ctx.prisma.alerta.count({ where: { motoId: bloqueada.id, tipo: 'MOVIMENTO_COM_BLOQUEIO' } })).toBe(1);
  });

  it('emite a posição no barramento (painel em tempo real) e alimenta o histórico de rota', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const recebidas: unknown[] = [];
    const off = ctx.events.on('moto.telemetria', (e) => recebidas.push(e));
    await enviar([posicao(moto.imeiRastreador!, -18.91, -48.27), posicao(moto.imeiRastreador!, -18.92, -48.27)]);
    off();
    expect(recebidas).toHaveLength(2);
    const de = new Date(T0 - 3_600_000).toISOString();
    const ate = new Date(T0 + 3_600_000).toISOString();
    const rota = await ctx.app.inject({ url: `/api/v1/rastreamento/motos/${moto.id}/rota?de=${de}&ate=${ate}`, headers: auth(base.adminToken) });
    expect(rota.json().pontos).toHaveLength(2);
    expect(rota.json().kmPercorridos).toBeCloseTo(1.1, 0);
    const frota = (await ctx.app.inject({ url: '/api/v1/rastreamento/frota', headers: auth(base.adminToken) })).json();
    expect(frota[0]).toMatchObject({ id: moto.id, ultimaLat: -18.92 });
  });
});
