import { describe, expect, it, vi } from 'vitest';
import { TraccarTrackerService } from '@/integrations/tracker/traccar.tracker.service';
import { TrackerDeviceNotFoundError } from '@/integrations/tracker';

type Rota = (url: URL, init: RequestInit) => { status: number; body: unknown };

function fakeFetch(rota: Rota) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const { status, body } = rota(url, init ?? {});
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

const cfg = { baseUrl: 'https://traccar.exemplo.com', token: 'tkn', timeoutMs: 1000, retries: 2 };
const posicao = {
  deviceId: 7,
  fixTime: '2026-12-01T12:00:00.000Z',
  latitude: -18.9,
  longitude: -48.2,
  speed: 2,
  attributes: { ignition: false, batteryLevel: 55 },
};

describe('TraccarTrackerService', () => {
  it('resolve deviceId pelo IMEI e usa cache', async () => {
    const fetchImpl = fakeFetch((url) => {
      expect(url.pathname).toBe('/api/devices');
      expect(url.searchParams.get('uniqueId')).toBe('860000000000001');
      return { status: 200, body: [{ id: 7, uniqueId: '860000000000001' }] };
    });
    const svc = new TraccarTrackerService({ ...cfg, fetchImpl });
    expect(await svc.resolveDeviceId('860000000000001')).toBe(7);
    expect(await svc.resolveDeviceId('860000000000001')).toBe(7);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('envia Authorization Bearer (token) ou Basic (usuário/senha)', async () => {
    const headers: string[] = [];
    const fetchImpl = fakeFetch((_u, init) => {
      headers.push((init.headers as Record<string, string>).Authorization!);
      return { status: 200, body: [] };
    });
    await new TraccarTrackerService({ ...cfg, fetchImpl }).resolveDeviceId('1');
    await new TraccarTrackerService({ ...cfg, token: undefined, user: 'u', password: 'p', fetchImpl }).resolveDeviceId('1');
    expect(headers).toEqual(['Bearer tkn', `Basic ${Buffer.from('u:p').toString('base64')}`]);
  });

  it('retorna null quando o device não existe', async () => {
    const svc = new TraccarTrackerService({ ...cfg, fetchImpl: fakeFetch(() => ({ status: 200, body: [] })) });
    expect(await svc.resolveDeviceId('000')).toBeNull();
    await expect(svc.sendBlockCommand('000', true)).rejects.toBeInstanceOf(TrackerDeviceNotFoundError);
  });

  it('busca telemetria e normaliza unidades', async () => {
    const fetchImpl = fakeFetch((url) =>
      url.pathname === '/api/devices'
        ? { status: 200, body: [{ id: 7, uniqueId: '860', status: 'online' }] }
        : { status: 200, body: [posicao] },
    );
    const t = await new TraccarTrackerService({ ...cfg, fetchImpl }).getVehicleTelemetry('860');
    expect(t).toMatchObject({ imei: '860', deviceId: 7, speedKmh: 3.7, ignition: false, batteryPercent: 55, online: true });
    expect(t.fixTime.toISOString()).toBe('2026-12-01T12:00:00.000Z');
  });

  it('envia engineStop / engineResume', async () => {
    const enviados: unknown[] = [];
    const fetchImpl = fakeFetch((url, init) => {
      if (url.pathname === '/api/devices') return { status: 200, body: [{ id: 7, uniqueId: '860' }] };
      enviados.push(JSON.parse(String(init.body)));
      return { status: 200, body: { id: 99 } };
    });
    const svc = new TraccarTrackerService({ ...cfg, fetchImpl });
    expect(await svc.sendBlockCommand('860', true)).toMatchObject({ success: true, providerCommandId: 99 });
    await svc.sendBlockCommand('860', false);
    expect(enviados).toEqual([
      { deviceId: 7, type: 'engineStop' },
      { deviceId: 7, type: 'engineResume' },
    ]);
  });

  it('faz retry em 5xx e desiste em 4xx', async () => {
    let chamadas = 0;
    const instavel = fakeFetch(() => (++chamadas < 3 ? { status: 503, body: {} } : { status: 200, body: [{ id: 1, uniqueId: 'x' }] }));
    expect(await new TraccarTrackerService({ ...cfg, fetchImpl: instavel }).resolveDeviceId('x')).toBe(1);
    expect(chamadas).toBe(3);

    let recusas = 0;
    const recusa = fakeFetch((url) => {
      if (url.pathname === '/api/devices') return { status: 200, body: [{ id: 1, uniqueId: 'x' }] };
      recusas++;
      return { status: 400, body: { message: 'comando não suportado' } };
    });
    const r = await new TraccarTrackerService({ ...cfg, fetchImpl: recusa }).sendBlockCommand('x', true);
    expect(r.success).toBe(false);
    expect(recusas).toBe(1);
  });

  it('normaliza payload de webhook (posição e evento)', () => {
    const svc = new TraccarTrackerService({ ...cfg, fetchImpl: fakeFetch(() => ({ status: 200, body: [] })) });
    const r = svc.normalizeWebhookPayload([
      { position: posicao, device: { id: 7, uniqueId: '860' } },
      { event: { type: 'geofenceExit' }, position: posicao, device: { id: 7, uniqueId: '860' } },
      { event: { type: 'deviceOffline' }, device: { id: 7, uniqueId: '860' } },
      'lixo',
    ]);
    expect(r).toHaveLength(2);
    expect(r[1]).toMatchObject({ eventType: 'geofenceExit', imei: '860' });
  });

  it('lista os devices do usuário do token para importar', async () => {
    const fetchImpl = fakeFetch((url) => {
      expect(url.pathname).toBe('/api/devices');
      expect(url.search).toBe('');
      return {
        status: 200,
        body: [
          { id: 9, uniqueId: '5302652', name: ' Moto 01 ', status: 'online', lastUpdate: '2026-12-10T12:00:00.000Z', model: 'GT06' },
          { id: 10, uniqueId: 'SN-2', status: 'offline', disabled: true },
          { id: 'x', uniqueId: 3 },
        ],
      };
    });
    const svc = new TraccarTrackerService({ ...cfg, fetchImpl });
    const devices = await svc.listDevices();
    expect(devices).toEqual([
      { deviceId: 9, uniqueId: '5302652', nome: 'Moto 01', online: true, ultimaAtualizacao: new Date('2026-12-10T12:00:00.000Z'), modelo: 'GT06', desativado: false },
      { deviceId: 10, uniqueId: 'SN-2', nome: 'SN-2', online: false, ultimaAtualizacao: null, modelo: null, desativado: true },
    ]);
    // Alimenta o cache: resolver o deviceId depois não chama o Traccar de novo.
    expect(await svc.resolveDeviceId('5302652')).toBe(9);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
