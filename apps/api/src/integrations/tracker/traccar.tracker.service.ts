import type { CurvaBateria } from '@mobloc/shared';
import { TrackerDeviceNotFoundError, TrackerService, TrackerUnavailableError } from './tracker.service';
import type { CommandResult, TrackerDevice, VehicleTelemetry } from './tracker.types';
import { CircuitBreaker, HttpStatusError, withRetry } from './http-resilience';
import { parseTraccarForward, parseTraccarPosition } from './traccar.payload';

export interface TraccarConfig {
  baseUrl: string;
  token?: string;
  user?: string;
  password?: string;
  timeoutMs: number;
  retries: number;
  /** TTL do cache imei → deviceId. */
  deviceCacheTtlMs?: number;
  curvaBateria?: CurvaBateria;
  fetchImpl?: typeof fetch;
}

interface TraccarDeviceDto {
  id: number;
  uniqueId: string;
  name?: string;
  model?: string | null;
  disabled?: boolean;
  status?: string;
  lastUpdate?: string;
  positionId?: number;
}

/**
 * Adapter do Traccar. Toda chamada externa passa por: timeout → retry exponencial
 * → circuit breaker. Os endpoints seguem a API pública do Traccar e precisam ser
 * confirmados na nossa instância (marcados com TODO(tracker)).
 */
export class TraccarTrackerService extends TrackerService {
  readonly provider = 'traccar';
  private readonly breaker = new CircuitBreaker(5, 30_000);
  private readonly deviceCache = new Map<string, { id: number; expiresAt: number }>();
  private readonly imeiByDeviceId = new Map<number, string>();
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly cfg: TraccarConfig) {
    super();
    this.fetchImpl = cfg.fetchImpl ?? fetch;
  }

  // ─── HTTP ────────────────────────────────────────────────

  private authHeader(): string {
    // Nossa instância é Traccar 6.3: aceita token de usuário via Bearer (preferido) ou Basic.
    if (this.cfg.token) return `Bearer ${this.cfg.token}`;
    const basic = Buffer.from(`${this.cfg.user ?? ''}:${this.cfg.password ?? ''}`).toString('base64');
    return `Basic ${basic}`;
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const url = new URL(path, this.cfg.baseUrl.endsWith('/') ? this.cfg.baseUrl : `${this.cfg.baseUrl}/`);
    const call = async (): Promise<T> => {
      const res = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: this.authHeader(),
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.cfg.timeoutMs),
      });
      const text = await res.text();
      const parsed: unknown = text ? safeJson(text) : null;
      if (!res.ok) throw new HttpStatusError(res.status, parsed);
      return parsed as T;
    };
    try {
      return await this.breaker.exec(() => withRetry(call, { retries: this.cfg.retries }));
    } catch (err) {
      if (err instanceof HttpStatusError && err.status < 500 && err.status !== 429) throw err;
      throw new TrackerUnavailableError(`Falha ao chamar o Traccar (${method} ${url.pathname})`, err);
    }
  }

  // ─── Devices ─────────────────────────────────────────────

  private async findDevice(imei: string): Promise<TraccarDeviceDto | null> {
    // TODO(tracker): confirmar endpoint/payload da nossa instância — GET /api/devices?uniqueId={imei}
    const devices = await this.request<TraccarDeviceDto[]>('GET', `api/devices?uniqueId=${encodeURIComponent(imei)}`);
    const device = Array.isArray(devices) ? devices[0] : undefined;
    if (!device) return null;
    this.cacheDevice(imei, device.id);
    return device;
  }

  async listDevices(): Promise<TrackerDevice[]> {
    // GET /api/devices sem filtro devolve os devices que o usuário do token enxerga.
    const devices = await this.request<TraccarDeviceDto[]>('GET', 'api/devices');
    if (!Array.isArray(devices)) return [];
    return devices
      .filter((d) => typeof d.id === 'number' && typeof d.uniqueId === 'string')
      .map((d) => {
        this.cacheDevice(d.uniqueId, d.id);
        const ultima = d.lastUpdate ? new Date(d.lastUpdate) : null;
        return {
          deviceId: d.id,
          uniqueId: d.uniqueId,
          nome: d.name?.trim() || d.uniqueId,
          online: d.status === 'online',
          ultimaAtualizacao: ultima && !Number.isNaN(ultima.getTime()) ? ultima : null,
          modelo: d.model?.trim() || null,
          desativado: d.disabled === true,
        };
      });
  }

  private cacheDevice(imei: string, id: number) {
    this.deviceCache.set(imei, { id, expiresAt: Date.now() + (this.cfg.deviceCacheTtlMs ?? 6 * 60 * 60 * 1000) });
    this.imeiByDeviceId.set(id, imei);
  }

  async resolveDeviceId(imei: string): Promise<number | null> {
    const cached = this.deviceCache.get(imei);
    if (cached && cached.expiresAt > Date.now()) return cached.id;
    const device = await this.findDevice(imei);
    return device?.id ?? null;
  }

  private async requireDeviceId(imei: string): Promise<number> {
    const id = await this.resolveDeviceId(imei);
    if (id === null) throw new TrackerDeviceNotFoundError(imei);
    return id;
  }

  // ─── Telemetria ──────────────────────────────────────────

  async getVehicleTelemetry(imei: string): Promise<VehicleTelemetry> {
    const device = await this.findDevice(imei);
    if (!device) throw new TrackerDeviceNotFoundError(imei);
    // TODO(tracker): confirmar endpoint/payload da nossa instância — GET /api/positions?deviceId={id}
    // (sem `from/to` o Traccar devolve a última posição do device).
    const positions = await this.request<Array<Record<string, unknown>>>(
      'GET',
      `api/positions?deviceId=${device.id}`,
    );
    const last = Array.isArray(positions) ? positions[positions.length - 1] : undefined;
    const t = last
      ? parseTraccarPosition(last, device, { curvaBateria: this.cfg.curvaBateria })
      : null;
    if (!t) throw new TrackerUnavailableError(`Sem posição recente para o rastreador ${imei}`);
    return t;
  }

  // ─── Comandos ────────────────────────────────────────────

  async sendBlockCommand(imei: string, block: boolean): Promise<CommandResult> {
    const deviceId = await this.requireDeviceId(imei);
    // TODO(tracker): confirmar endpoint/payload da nossa instância — POST /api/commands/send
    // com { deviceId, type: "engineStop" | "engineResume" }. Alguns protocolos exigem
    // comando customizado (`type: "custom", attributes: { data: "..." }`).
    // TODO(tracker): confirmar se a resposta 202 (enfileirado, device offline) deve virar status AGENDADO.
    try {
      const raw = await this.request<Record<string, unknown> | null>('POST', 'api/commands/send', {
        deviceId,
        type: block ? 'engineStop' : 'engineResume',
      });
      const id = raw && (typeof raw.id === 'number' || typeof raw.id === 'string') ? raw.id : undefined;
      return { success: true, providerCommandId: id, message: 'Comando enviado ao Traccar', raw };
    } catch (err) {
      if (err instanceof HttpStatusError) {
        return { success: false, message: `Traccar recusou o comando (HTTP ${err.status})`, raw: err.body };
      }
      throw err;
    }
  }

  // ─── Webhook ─────────────────────────────────────────────

  normalizeWebhookPayload(body: unknown): VehicleTelemetry[] {
    return parseTraccarForward(body, {
      curvaBateria: this.cfg.curvaBateria,
      imeiByDeviceId: (id) => this.imeiByDeviceId.get(id),
    });
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
