import type { Prisma, PrismaClient } from '@prisma/client';
import type { VehicleTelemetry } from '@/integrations/tracker';

export interface MotoRastreada {
  id: string;
  tenantId: string;
  imeiRastreador: string | null;
  ultimaComunicacaoEm: Date | null;
  status: string;
  bloqueada: boolean;
}

/**
 * O webhook chega sem tenant: a moto é localizada pelo IMEI (único global) e o
 * tenant é derivado dela. Toda gravação abaixo usa o `tenantId` da moto.
 * As colunas PostGIS são escritas via SQL encapsulado aqui.
 */
export class TelemetriaRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findMoto(imei: string, deviceId?: number): Promise<MotoRastreada | null> {
    const select = { id: true, tenantId: true, imeiRastreador: true, ultimaComunicacaoEm: true, status: true, bloqueada: true } as const;
    const porImei = await this.prisma.moto.findFirst({ where: { imeiRastreador: imei, deletedAt: null }, select });
    if (porImei || deviceId === undefined) return porImei;
    return this.prisma.moto.findFirst({ where: { trackerDeviceId: deviceId, deletedAt: null }, select });
  }

  /**
   * Insere a posição de forma idempotente (UNIQUE imei+fixTime).
   * Retorna `true` se gravou, `false` se era duplicada.
   */
  async inserirLogIdempotente(moto: MotoRastreada, t: VehicleTelemetry): Promise<boolean> {
    const payload = JSON.stringify(t.raw ?? null);
    const rows = await this.prisma.$queryRaw<Array<{ id: bigint }>>`
      INSERT INTO "logs_rastreamento"
        ("tenantId", "motoId", "imei", "lat", "lng", "geo", "velocidadeKmh", "ignicao", "bateria", "eventoTipo", "payloadBruto", "fixTime")
      VALUES (
        ${moto.tenantId}, ${moto.id}, ${t.imei}, ${t.latitude}, ${t.longitude},
        ST_SetSRID(ST_MakePoint(${t.longitude}, ${t.latitude}), 4326)::geography,
        ${t.speedKmh}, ${t.ignition}, ${t.batteryPercent}, ${t.eventType ?? null}, ${payload}::jsonb, ${t.fixTime}
      )
      ON CONFLICT ("imei", "fixTime") DO NOTHING
      RETURNING "id"`;
    return rows.length > 0;
  }

  /** Atualiza o "último estado" da moto — só se a posição for mais nova que a atual. */
  async atualizarUltimoEstado(moto: MotoRastreada, t: VehicleTelemetry): Promise<boolean> {
    const n = await this.prisma.$executeRaw`
      UPDATE "motos" SET
        "ultimaLat" = ${t.latitude},
        "ultimaLng" = ${t.longitude},
        "ultimaPosicaoGeo" = ST_SetSRID(ST_MakePoint(${t.longitude}, ${t.latitude}), 4326)::geography,
        "velocidadeKmh" = ${t.speedKmh},
        "ignicao" = COALESCE(${t.ignition}::boolean, "ignicao"),
        "bateriaAtual" = COALESCE(${t.batteryPercent}::int, "bateriaAtual"),
        "trackerDeviceId" = COALESCE(${t.deviceId ?? null}::int, "trackerDeviceId"),
        "ultimaComunicacaoEm" = ${t.fixTime},
        "updatedAt" = NOW()
      WHERE "id" = ${moto.id}
        AND ("ultimaComunicacaoEm" IS NULL OR "ultimaComunicacaoEm" <= ${t.fixTime})`;
    return n > 0;
  }

  /**
   * Pacote de status sem posição nova (mesmo imei + fixTime de uma posição já gravada):
   * atualiza ignição/bateria se ele não for mais antigo que a última posição da moto.
   */
  async atualizarAtributosDeStatus(moto: MotoRastreada, t: VehicleTelemetry): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE "motos" SET
        "ignicao" = COALESCE(${t.ignition}::boolean, "ignicao"),
        "bateriaAtual" = COALESCE(${t.batteryPercent}::int, "bateriaAtual"),
        "updatedAt" = NOW()
      WHERE "id" = ${moto.id}
        AND ("ultimaComunicacaoEm" IS NULL OR "ultimaComunicacaoEm" <= ${t.fixTime})`;
  }

  findTenantConfig(tenantId: string): Promise<{ configuracoes: Prisma.JsonValue } | null> {
    return this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { configuracoes: true } });
  }
}
