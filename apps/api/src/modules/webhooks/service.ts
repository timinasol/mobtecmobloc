import { lerConfiguracoesTenant, type TenantConfiguracoes } from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { TrackerService, VehicleTelemetry } from '@/integrations/tracker';
import type { MotoRastreada, TelemetriaRepository } from './repository';
import type { MonitorService } from '@/modules/geofences/monitor.service';
import type { EventBus } from '@/lib/events';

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
    private readonly extras: { monitor?: MonitorService; events?: EventBus } = {},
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
        // O Traccar encaminha a frota inteira; rastreador de fora do Mobloc é o caso comum.
        this.log.debug({ imei: t.imei, deviceId: t.deviceId }, 'Telemetria de rastreador não vinculado a nenhuma moto');
        continue;
      }
      const inserido = await this.repo.inserirLogIdempotente(moto, t);
      if (!inserido) {
        // GT06 e outros mandam ignição/bateria em pacotes de status que reaproveitam a
        // última posição (mesmo fixTime): aproveita só esses atributos.
        if (t.ignition !== null || t.batteryPercent !== null) await this.repo.atualizarAtributosDeStatus(moto, t);
        r.duplicados++;
        continue;
      }
      const maisRecente = await this.repo.atualizarUltimoEstado(moto, t);
      r.processados++;
      // Posições atrasadas (fora de ordem) só entram no histórico.
      if (!maisRecente) continue;

      this.extras.events?.emit('moto.telemetria', {
        tenantId: moto.tenantId,
        motoId: moto.id,
        lat: t.latitude,
        lng: t.longitude,
        speedKmh: t.speedKmh,
        ignition: t.ignition,
        bateria: t.batteryPercent,
        fixTime: t.fixTime,
      });
      try {
        const cfg = await this.configTenant(moto.tenantId);
        if (t.batteryPercent !== null && t.batteryPercent < cfg.bateriaMinima) {
          await this.onBateriaBaixa(moto, t, cfg);
        }
        await this.onGeofenceCheck(moto, t);
        await this.extras.monitor?.verificarMovimento(this.posicao(moto, t), moto);
        await this.extras.monitor?.verificarDevolucao(this.posicao(moto, t), { raioMetros: cfg.raioDevolucaoMetros, janelaMinutos: Math.max(60, cfg.avisoTerminoMinutos) });
      } catch (err) {
        // Monitoramento nunca derruba a ingestão de telemetria.
        this.log.error({ err, motoId: moto.id }, 'Falha no monitoramento da posição');
      }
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

  /** Bateria abaixo do mínimo do tenant → alerta (deduplicado) + push ao cliente. */
  async onBateriaBaixa(moto: MotoRastreada, t: VehicleTelemetry, cfg: TenantConfiguracoes): Promise<void> {
    await this.extras.monitor?.verificarBateria(this.posicao(moto, t), cfg.bateriaMinima);
  }

  private posicao(moto: MotoRastreada, t: VehicleTelemetry) {
    return { tenantId: moto.tenantId, motoId: moto.id, lat: t.latitude, lng: t.longitude, speedKmh: t.speedKmh, bateria: t.batteryPercent, fixTime: t.fixTime };
  }

  /** Cercas virtuais: entrada/saída → EventoGeofence, Alerta, push e bloqueio progressivo se configurado. */
  async onGeofenceCheck(moto: MotoRastreada, t: VehicleTelemetry): Promise<void> {
    await this.extras.monitor?.verificarGeofences(this.posicao(moto, t));
  }
}
