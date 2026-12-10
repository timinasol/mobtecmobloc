import { TrackerService } from './tracker.service';
import type { CommandResult, TrackerDevice, VehicleTelemetry } from './tracker.types';
import { parseTraccarForward } from './traccar.payload';

/** Centro de Uberlândia-MG. */
const BASE = { lat: -18.9186, lng: -48.2772 };

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Rastreador simulado para desenvolvimento e testes.
 * Cada IMEI tem uma posição estável num raio de ~3 km de Uberlândia e uma
 * bateria que descarrega lentamente com o tempo. Nos testes, use `setTelemetry`
 * para forçar velocidade/ignição (ex.: testar a trava de bloqueio).
 */
export class MockTrackerService extends TrackerService {
  readonly provider = 'mock';
  private readonly overrides = new Map<string, Partial<VehicleTelemetry>>();
  private readonly offline = new Set<string>();
  readonly comandosEnviados: Array<{ imei: string; block: boolean; at: Date }> = [];

  constructor(private readonly now: () => Date = () => new Date()) {
    super();
  }

  setTelemetry(imei: string, t: Partial<VehicleTelemetry>): void {
    this.overrides.set(imei, { ...this.overrides.get(imei), ...t });
  }

  setOffline(imei: string, offline = true): void {
    if (offline) this.offline.add(imei);
    else this.offline.delete(imei);
  }

  reset(): void {
    this.overrides.clear();
    this.offline.clear();
    this.comandosEnviados.length = 0;
    this.devices = null;
  }

  async getVehicleTelemetry(imei: string): Promise<VehicleTelemetry> {
    const h = hash(imei);
    const agora = this.now();
    const angulo = ((h % 360) * Math.PI) / 180;
    const raio = ((h % 1000) / 1000) * 0.027; // ~3 km
    const minutos = Math.floor(agora.getTime() / 60_000);
    const bateria = 100 - ((minutos + (h % 80)) % 85); // 15–100%
    const base: VehicleTelemetry = {
      imei,
      deviceId: (h % 90_000) + 10_000,
      latitude: Number((BASE.lat + Math.sin(angulo) * raio).toFixed(7)),
      longitude: Number((BASE.lng + Math.cos(angulo) * raio).toFixed(7)),
      speedKmh: 0,
      ignition: false,
      batteryPercent: bateria,
      online: !this.offline.has(imei),
      fixTime: agora,
      raw: { mock: true },
    };
    return { ...base, ...this.overrides.get(imei) };
  }

  async sendBlockCommand(imei: string, block: boolean): Promise<CommandResult> {
    if (this.offline.has(imei)) {
      return { success: false, message: 'Rastreador offline (mock)', raw: { mock: true } };
    }
    this.comandosEnviados.push({ imei, block, at: this.now() });
    return {
      success: true,
      providerCommandId: `mock-${this.comandosEnviados.length}`,
      message: block ? 'engineStop enviado (mock)' : 'engineResume enviado (mock)',
      raw: { mock: true, type: block ? 'engineStop' : 'engineResume' },
    };
  }

  /** Devices simulados; nos testes, substitua com `setDevices`. */
  private devices: TrackerDevice[] | null = null;

  setDevices(devices: TrackerDevice[] | null): void {
    this.devices = devices;
  }

  async listDevices(): Promise<TrackerDevice[]> {
    if (this.devices) return this.devices;
    const agora = this.now();
    return ['352093081234561', '352093081234562', '352093081234563'].map((uniqueId, i) => ({
      deviceId: (hash(uniqueId) % 90_000) + 10_000,
      uniqueId,
      nome: `Moto simulada ${i + 1}`,
      online: !this.offline.has(uniqueId),
      ultimaAtualizacao: agora,
      modelo: null,
      desativado: false,
    }));
  }

  async resolveDeviceId(imei: string): Promise<number | null> {
    return (hash(imei) % 90_000) + 10_000;
  }

  /** Aceita o mesmo formato do Traccar, para que os testes usem payloads realistas. */
  normalizeWebhookPayload(body: unknown): VehicleTelemetry[] {
    return parseTraccarForward(body);
  }
}
