import { z } from 'zod';
import { StatusMoto } from '../enums';
import { normalizarVin, validarVin } from '../vin';
import { paginacaoQuerySchema, paginado } from './common';

const MENSAGEM_VIN = 'Chassi (VIN) inválido: deve ter 17 caracteres alfanuméricos, sem as letras I, O e Q';

export const vinSchema = z
  .string()
  .transform(normalizarVin)
  .refine((v) => validarVin(v).valido, { message: MENSAGEM_VIN });

/** IMEI: 15 dígitos (alguns rastreadores usam IDs de 10–20 dígitos). */
export const imeiSchema = z
  .string()
  .trim()
  .regex(/^\d{10,20}$/, 'IMEI deve conter de 10 a 20 dígitos');

export const statusMotoSchema = z.nativeEnum(StatusMoto);

export const motoCreateSchema = z.object({
  chassi: vinSchema,
  numeroMotor: z.string().trim().min(3).max(40).transform((s) => s.toUpperCase()),
  modelo: z.string().trim().min(1).max(80),
  marca: z.string().trim().min(1).max(80),
  cor: z.string().trim().min(1).max(40),
  ano: z.number().int().min(2000).max(2100),
  imeiRastreador: imeiSchema.optional(),
  hodometroKm: z.number().nonnegative().default(0),
  autonomiaKm: z.number().int().positive().optional(),
  potenciaW: z.number().int().positive().optional(),
  numeroSerieBateria: z.string().trim().max(60).optional(),
  modeloBateria: z.enum(['LITIO_72V', 'LITIO_60V']).default('LITIO_72V'),
  pontoRetiradaId: z.string().optional(),
  valorDiariaRefCentavos: z.number().int().min(0).optional(),
  fotos: z.array(z.object({ storageKey: z.string(), legenda: z.string().optional() })).max(20).optional(),
});
export type MotoCreateInput = z.infer<typeof motoCreateSchema>;

export const motoUpdateSchema = motoCreateSchema
  .omit({ chassi: true })
  .partial()
  .extend({ imeiRastreador: imeiSchema.nullable().optional() })
  .refine((o) => Object.keys(o).length > 0, { message: 'Informe ao menos um campo' });
export type MotoUpdateInput = z.infer<typeof motoUpdateSchema>;

export const motoStatusUpdateSchema = z.object({
  status: statusMotoSchema,
  motivo: z.string().trim().min(3).max(500).optional(),
});
export type MotoStatusUpdateInput = z.infer<typeof motoStatusUpdateSchema>;

export const motoListQuerySchema = paginacaoQuerySchema.extend({
  status: statusMotoSchema.optional(),
  modelo: z.string().trim().optional(),
  cor: z.string().trim().optional(),
  /** Busca parcial por chassi ou IMEI. */
  busca: z.string().trim().optional(),
  pontoRetiradaId: z.string().optional(),
});
export type MotoListQuery = z.infer<typeof motoListQuerySchema>;

export const motoBloqueioSchema = z.object({
  bloquear: z.boolean(),
  motivo: z.string().trim().min(3, 'Motivo obrigatório').max(500),
});
export type MotoBloqueioInput = z.infer<typeof motoBloqueioSchema>;

export const motoResponseSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  chassi: z.string(),
  numeroMotor: z.string(),
  modelo: z.string(),
  marca: z.string(),
  cor: z.string(),
  ano: z.number().int(),
  imeiRastreador: z.string().nullable(),
  trackerDeviceId: z.number().int().nullable(),
  status: statusMotoSchema,
  bateriaAtual: z.number().int().nullable(),
  ultimaLat: z.number().nullable(),
  ultimaLng: z.number().nullable(),
  ignicao: z.boolean().nullable(),
  velocidadeKmh: z.number().nullable(),
  ultimaComunicacaoEm: z.date().nullable(),
  bloqueada: z.boolean(),
  hodometroKm: z.number(),
  autonomiaKm: z.number().int().nullable().optional(),
  potenciaW: z.number().int().nullable().optional(),
  numeroSerieBateria: z.string().nullable().optional(),
  modeloBateria: z.string().optional(),
  pontoRetiradaId: z.string().nullable().optional(),
  valorDiariaRefCentavos: z.number().int().nullable().optional(),
  fotos: z.array(z.object({ storageKey: z.string(), url: z.string().optional(), legenda: z.string().optional() })).optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type MotoResponse = z.infer<typeof motoResponseSchema>;

export const motoListResponseSchema = paginado(motoResponseSchema);

export const telemetriaResponseSchema = z.object({
  imei: z.string(),
  deviceId: z.number().int().optional(),
  latitude: z.number(),
  longitude: z.number(),
  speedKmh: z.number(),
  ignition: z.boolean().nullable(),
  batteryPercent: z.number().nullable(),
  online: z.boolean(),
  fixTime: z.date(),
});

export const comandoResponseSchema = z.object({
  id: z.string(),
  tipo: z.enum(['BLOQUEIO', 'DESBLOQUEIO']),
  origem: z.enum(['SISTEMA', 'USUARIO']),
  status: z.enum(['ENVIADO', 'CONFIRMADO', 'FALHOU', 'AGENDADO']),
  motivo: z.string(),
  criadoEm: z.date(),
});
