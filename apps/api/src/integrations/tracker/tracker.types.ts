/** DTO interno único de telemetria — independente do provedor de rastreamento. */
export interface VehicleTelemetry {
  imei: string;
  deviceId?: number;
  latitude: number;
  longitude: number;
  speedKmh: number;
  ignition: boolean | null;
  batteryPercent: number | null;
  online: boolean;
  fixTime: Date;
  /** Tipo do evento quando a telemetria vier de um evento (ex.: geofenceExit, alarm). */
  eventType?: string | null;
  raw: unknown;
}

export interface CommandResult {
  success: boolean;
  providerCommandId?: string | number;
  message?: string;
  raw?: unknown;
}
