import { CURVA_LITIO_72V, nosParaKmh, voltsParaPercentual, type CurvaBateria } from '@mobloc/shared';
import type { VehicleTelemetry } from './tracker.types';

/**
 * Parser dos objetos do Traccar (Position / Device / Event) para `VehicleTelemetry`.
 * Referência: https://www.traccar.org/api-reference/
 *
 * Formatos de encaminhamento suportados:
 *   - Posição (`forward.url` + `forward.json=true`): `{ position, device }`
 *   - Evento  (`event.forward.url`):                 `{ event, position, device }`
 *   - Lista dos anteriores (lote).
 *
 * TODO(tracker): confirmar com a nossa instância o formato exato enviado em
 * `forward.json` / `event.forward.url` (versões < 5.x enviam campos diferentes).
 */

interface TraccarPosition {
  id?: number;
  deviceId?: number;
  fixTime?: string;
  deviceTime?: string;
  serverTime?: string;
  latitude?: number;
  longitude?: number;
  speed?: number; // nós
  valid?: boolean;
  attributes?: Record<string, unknown>;
}

interface TraccarDevice {
  id?: number;
  uniqueId?: string; // IMEI
  status?: string; // online | offline | unknown
  lastUpdate?: string;
}

interface TraccarEvent {
  type?: string;
  deviceId?: number;
  eventTime?: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export interface ParseOptions {
  /** Curva de conversão volts → % (por modelo de bateria). */
  curvaBateria?: CurvaBateria;
  /** Fallback quando o payload não traz o IMEI mas o deviceId é conhecido. */
  imeiByDeviceId?: (deviceId: number) => string | undefined;
}

/** Nível de bateria em % a partir dos atributos do Traccar. */
export function extrairBateria(attrs: Record<string, unknown>, curva: CurvaBateria = CURVA_LITIO_72V): number | null {
  // TODO(tracker): confirmar qual atributo nosso rastreador envia (batteryLevel %, battery V ou power V).
  const pct = num(attrs.batteryLevel);
  if (pct !== null) return Math.max(0, Math.min(100, Math.round(pct)));
  const volts = num(attrs.battery) ?? num(attrs.power);
  // Rastreadores costumam reportar a tensão da bateria interna (~4 V) em `battery`;
  // só convertemos tensões compatíveis com a bateria de tração.
  if (volts !== null && volts > 20) return voltsParaPercentual(volts, curva);
  return null;
}

export function parseTraccarPosition(
  position: TraccarPosition,
  device: TraccarDevice | undefined,
  opts: ParseOptions = {},
  eventType?: string | null,
): VehicleTelemetry | null {
  const lat = num(position.latitude);
  const lng = num(position.longitude);
  const deviceId = num(position.deviceId) ?? num(device?.id) ?? undefined;
  const imei = device?.uniqueId ?? (deviceId !== undefined ? opts.imeiByDeviceId?.(deviceId) : undefined);
  const fix = position.fixTime ?? position.deviceTime ?? position.serverTime;
  if (lat === null || lng === null || !imei || !fix) return null;
  const fixTime = new Date(fix);
  if (Number.isNaN(fixTime.getTime())) return null;

  const attrs = isObj(position.attributes) ? position.attributes : {};
  const ignition = typeof attrs.ignition === 'boolean' ? attrs.ignition : null;

  return {
    imei: String(imei),
    deviceId,
    latitude: lat,
    longitude: lng,
    speedKmh: nosParaKmh(num(position.speed) ?? 0),
    ignition,
    batteryPercent: extrairBateria(attrs, opts.curvaBateria),
    online: device?.status ? device.status === 'online' : true,
    fixTime,
    eventType: eventType ?? null,
    raw: { position, device },
  };
}

/** Normaliza o corpo do webhook do Traccar (objeto único ou lote). */
export function parseTraccarForward(body: unknown, opts: ParseOptions = {}): VehicleTelemetry[] {
  const itens = Array.isArray(body) ? body : [body];
  const out: VehicleTelemetry[] = [];
  for (const item of itens) {
    if (!isObj(item)) continue;
    const position = isObj(item.position) ? (item.position as TraccarPosition) : undefined;
    const device = isObj(item.device) ? (item.device as TraccarDevice) : undefined;
    const event = isObj(item.event) ? (item.event as TraccarEvent) : undefined;
    if (!position) continue; // eventos sem posição (ex.: deviceOffline) — tratados na Fase 6
    const t = parseTraccarPosition(position, device, opts, event?.type);
    if (t) out.push({ ...t, raw: item });
  }
  return out;
}
