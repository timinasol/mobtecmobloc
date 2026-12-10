import type { CommandResult, TrackerDevice, VehicleTelemetry } from './tracker.types';

/**
 * Porta (Ports & Adapters) para o sistema de rastreamento.
 * Implementações: TraccarTrackerService (produção) e MockTrackerService (dev/testes).
 * Escolha via env `TRACKER_PROVIDER=traccar|mock`.
 */
export abstract class TrackerService {
  abstract readonly provider: string;

  /** Telemetria ao vivo (última posição conhecida) do veículo. */
  abstract getVehicleTelemetry(imei: string): Promise<VehicleTelemetry>;

  /** Bloqueia (`block=true`, corte de motor) ou desbloqueia o veículo. */
  abstract sendBlockCommand(imei: string, block: boolean): Promise<CommandResult>;

  /** Resolve o ID interno do device no provedor a partir do IMEI. `null` se não existir. */
  abstract resolveDeviceId(imei: string): Promise<number | null>;

  /** Dispositivos que o usuário do rastreador enxerga (para importar motos). */
  abstract listDevices(): Promise<TrackerDevice[]>;

  /** Converte o corpo recebido no webhook para o DTO interno. Ignora itens inválidos. */
  abstract normalizeWebhookPayload(body: unknown): VehicleTelemetry[];
}

export class TrackerDeviceNotFoundError extends Error {
  constructor(public readonly imei: string) {
    super(`Rastreador ${imei} não encontrado no provedor`);
    this.name = 'TrackerDeviceNotFoundError';
  }
}

export class TrackerUnavailableError extends Error {
  constructor(message: string, public override readonly cause?: unknown) {
    super(message);
    this.name = 'TrackerUnavailableError';
  }
}
