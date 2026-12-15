import { z } from 'zod';
import {
  AcaoGeofence,
  CategoriaChamado,
  StatusChamado,
  StatusManutencao,
  StatusSinistro,
  TipoAlerta,
  TipoGeofence,
  TipoManutencao,
  TipoSinistro,
} from '../enums';
import { booleanoQuery, paginacaoQuerySchema } from './common';

const coord = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

/** Polígono GeoJSON simples (um anel externo, fechado). */
export const poligonoGeoJsonSchema = z
  .object({ type: z.literal('Polygon'), coordinates: z.array(z.array(coord).min(4)).min(1).max(1) })
  .refine(
    (p) => {
      const anel = p.coordinates[0]!;
      const [a, b] = [anel[0]!, anel[anel.length - 1]!];
      return a[0] === b[0] && a[1] === b[1];
    },
    { message: 'O polígono deve ser fechado (primeiro ponto = último ponto)' },
  );
export type PoligonoGeoJson = z.infer<typeof poligonoGeoJsonSchema>;

export const geofenceCreateSchema = z.object({
  nome: z.string().trim().min(2).max(80),
  tipo: z.nativeEnum(TipoGeofence),
  acao: z.nativeEnum(AcaoGeofence).default('ALERTA'),
  geojson: poligonoGeoJsonSchema,
  ativo: z.boolean().default(true),
});
export const geofenceUpdateSchema = geofenceCreateSchema.partial();

export const alertaListQuerySchema = paginacaoQuerySchema.extend({
  tipo: z.nativeEnum(TipoAlerta).optional(),
  resolvido: booleanoQuery.optional(),
  motoId: z.string().optional(),
});

export const manutencaoCreateSchema = z.object({
  motoId: z.string(),
  tipo: z.nativeEnum(TipoManutencao),
  descricao: z.string().trim().min(3).max(2000),
  oficina: z.string().trim().max(120).optional(),
  hodometroKm: z.number().min(0).optional(),
});
export const manutencaoUpdateSchema = z
  .object({
    status: z.nativeEnum(StatusManutencao),
    custoCentavos: z.number().int().min(0),
    pecas: z.array(z.object({ nome: z.string(), quantidade: z.number().int().min(1), valorCentavos: z.number().int().min(0) })),
    oficina: z.string().trim().max(120),
    proximaKm: z.number().min(0),
    proximaData: z.coerce.date(),
    descricao: z.string().trim().min(3).max(2000),
  })
  .partial();
export const manutencaoListQuerySchema = paginacaoQuerySchema.extend({
  status: z.nativeEnum(StatusManutencao).optional(),
  motoId: z.string().optional(),
});

export const sinistroCreateSchema = z.object({
  motoId: z.string(),
  locacaoId: z.string().optional(),
  tipo: z.nativeEnum(TipoSinistro),
  descricao: z.string().trim().min(3).max(4000),
  boletimOcorrencia: z.string().trim().max(60).optional(),
  ocorridoEm: z.coerce.date(),
  anexos: z.array(z.object({ storageKey: z.string(), nome: z.string() })).default([]),
});
export const sinistroUpdateSchema = z
  .object({
    status: z.nativeEnum(StatusSinistro),
    impactoCentavos: z.number().int().min(0),
    boletimOcorrencia: z.string().trim().max(60),
    descricao: z.string().trim().min(3).max(4000),
  })
  .partial();

export const chamadoCreateSchema = z.object({
  categoria: z.nativeEnum(CategoriaChamado),
  descricao: z.string().trim().min(5).max(2000),
  fotos: z.array(z.object({ storageKey: z.string() })).max(10).default([]),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export const chamadoUpdateSchema = z
  .object({ status: z.nativeEnum(StatusChamado), atendenteId: z.string().nullable(), resposta: z.string().trim().max(2000) })
  .partial();
export const chamadoListQuerySchema = paginacaoQuerySchema.extend({
  status: z.nativeEnum(StatusChamado).optional(),
  categoria: z.nativeEnum(CategoriaChamado).optional(),
});

export const mensagemCreateSchema = z.object({
  texto: z.string().trim().min(1).max(4000),
  anexoKey: z.string().optional(),
});

export const pontoCreateSchema = z.object({
  nome: z.string().trim().min(2).max(80),
  endereco: z.string().trim().min(5).max(200),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  telefone: z.string().max(20).optional(),
  horario: z.string().max(120).optional(),
  ativo: z.boolean().default(true),
});
export const pontoUpdateSchema = pontoCreateSchema.partial();

export const periodoQuerySchema = z.object({
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  formato: z.enum(['json', 'csv']).default('json'),
});
export const rotaQuerySchema = z.object({ de: z.coerce.date(), ate: z.coerce.date() });
