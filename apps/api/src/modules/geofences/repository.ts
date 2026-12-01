import type { PrismaClient } from '@prisma/client';
import type { PoligonoGeoJson } from '@mobloc/shared';

export interface GeofenceAtingida {
  id: string;
  nome: string;
  tipo: 'PERMITIDA' | 'PATIO' | 'PROIBIDA';
  acao: 'ALERTA' | 'BLOQUEIO';
}

/** Acesso às colunas PostGIS (geography) — sempre via SQL encapsulado aqui. */
export class GeofenceRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async criar(tenantId: string, input: { nome: string; tipo: string; acao: string; geojson: PoligonoGeoJson; ativo: boolean }): Promise<string> {
    const json = JSON.stringify(input.geojson);
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "geofences" ("id", "tenantId", "nome", "tipo", "acao", "geojson", "area", "ativo", "updatedAt")
      VALUES (
        ${'gf_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20)}, ${tenantId}, ${input.nome},
        ${input.tipo}::"TipoGeofence", ${input.acao}::"AcaoGeofence", ${json}::jsonb,
        ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326)::geography, ${input.ativo}, NOW()
      )
      RETURNING "id"`;
    return rows[0]!.id;
  }

  async atualizarArea(tenantId: string, id: string, geojson: PoligonoGeoJson) {
    const json = JSON.stringify(geojson);
    await this.prisma.$executeRaw`
      UPDATE "geofences" SET "geojson" = ${json}::jsonb, "area" = ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326)::geography, "updatedAt" = NOW()
      WHERE "id" = ${id} AND "tenantId" = ${tenantId}`;
  }

  /** Cercas ativas do tenant que contêm o ponto (ST_Covers sobre geography, usa índice GIST). */
  contendoPonto(tenantId: string, lat: number, lng: number) {
    return this.prisma.$queryRaw<GeofenceAtingida[]>`
      SELECT "id", "nome", "tipo"::text AS "tipo", "acao"::text AS "acao"
      FROM "geofences"
      WHERE "tenantId" = ${tenantId} AND "ativo" = true
        AND ST_Covers("area", ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography)`;
  }

  ativas(tenantId: string) {
    return this.prisma.$queryRaw<GeofenceAtingida[]>`
      SELECT "id", "nome", "tipo"::text AS "tipo", "acao"::text AS "acao" FROM "geofences" WHERE "tenantId" = ${tenantId} AND "ativo" = true`;
  }
}
