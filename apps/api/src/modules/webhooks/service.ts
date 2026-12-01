import { lerConfiguracoesTenant, type TenantConfiguracoes } from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { TrackerService, VehicleTelemetry } from '@/integrations/tracker';
import type { MotoRastreada, TelemetriaRepository } from './repository';

export interface ResultadoWebhook {
  recebidos: number;
  processados: number;
  duplicados: number;
  ignorados: number;
}

export class TelemetriaWebhookService {
  private readonly configCache = new Map<string, { cfg: TenantConfiguracoes; exp: number }>();

  constructor(
    private readonly repo: TelemetriaRepository,
    private readonly tracker: TrackerService,
    private readonly log: FastifyBaseLogger,
  ) {}

  /**
   * Processa o payload do rastreador.
   * Hoje roda inline (rápido: 1 INSERT + 1 UPDATE por posição).
   * TODO(Fase 2): enfileirar no BullMQ e responder 202 quando o volume crescer.
   */
  async processar(body: unknown): Promise<ResultadoWebhook> {
    const telemetrias = this.tracker.normalizeWebhookPayload(body);
    const r: ResultadoWebhook = { recebidos: telemetrias.length, processados: 0, duplicados: 0, ignorados: 0 };

    for (const t of telemetrias) {
      const moto = await this.repo.findMoto(t.imei, t.deviceId);
      if (!moto) {
        r.ignorados++;
        this.log.warn({ imei: t.imei, deviceId: t.deviceId }, 'Telemetria de rastreador não vinculado a nenhuma moto');
        continue;
      }
      const inserido = await this.repo.inserirLogIdempotente(moto, t);
      if (!inserido) {
        r.duplicados++;
        continue;
      }
      await this.repo.atualizarUltimoEstado(moto, t);
      r.processados++;

      const cfg = await this.configTenant(moto.tenantId);
      if (t.batteryPercent !== null && t.batteryPercent < cfg.bateriaMinima) {
        await this.onBateriaBaixa(moto, t, cfg);
      }
      await this.onGeofenceCheck(moto, t);
    }
    return r;
  }

  private async configTenant(tenantId: string): Promise<TenantConfiguracoes> {
    const c = this.configCache.get(tenantId);
    if (c && c.exp > Date.now()) return c.cfg;
    const t = await this.repo.findTenantConfig(tenantId);
    const cfg = lerConfiguracoesTenant(t?.configuracoes);
    this.configCache.set(tenantId, { cfg, exp: Date.now() + 60_000 });
    return cfg;
  }

  /**
   * Gancho: bateria abaixo do mínimo do tenant.
   * TODO(Fase 6): criar Alerta, notificar cliente (push) e central, com deduplicação por janela de tempo.
   */
  async onBateriaBaixa(moto: MotoRastreada, t: VehicleTelemetry, cfg: TenantConfiguracoes): Promise<void> {
    this.log.info({ motoId: moto.id, bateria: t.batteryPercent, minimo: cfg.bateriaMinima }, 'Bateria baixa (gancho Fase 6)');
  }

  /**
   * Gancho: verificação de cercas virtuais (ST_Covers no polígono do tenant).
   * TODO(Fase 6): comparar com a última posição, gerar EventoGeofence/Alerta e bloqueio progressivo se configurado.
   */
  async onGeofenceCheck(_moto: MotoRastreada, _t: VehicleTelemetry): Promise<void> {
    // intencionalmente vazio na Fase 1
  }
}
