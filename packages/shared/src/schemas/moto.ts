import { z } from 'zod';
import { isCpfOuCnpjValido } from '../cpf';
import { StatusMoto } from '../enums';
import { normalizarVin, validarVin } from '../vin';
import { paginacaoQuerySchema, paginado } from './common';

const MENSAGEM_VIN = 'Chassi (VIN) inválido: deve ter 17 caracteres alfanuméricos, sem as letras I, O e Q';

export const vinSchema = z
  .string()
  .transform(normalizarVin)
  .refine((v) => validarVin(v).valido, { message: MENSAGEM_VIN });

/**
 * Identificador do rastreador = `uniqueId` do device no Traccar: IMEI, número de série ou outro ID.
 * Precisa ser único (o webhook localiza a moto por ele).
 */
export const imeiSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._:-]{4,40}$/, 'Identificador inválido: use de 4 a 40 letras, números, ponto, hífen ou dois-pontos');

/** CPF ou CNPJ do pagador (Traccar: "Só números, 11 ou 14 dígitos"). Guardado só com dígitos. */
export const cpfCnpjSchema = z
  .string()
  .transform((s) => s.replace(/\D/g, ''))
  .refine(isCpfOuCnpjValido, { message: 'CPF ou CNPJ inválido (11 ou 14 dígitos)' });

export const statusMotoSchema = z.nativeEnum(StatusMoto);

/**
 * Cadastro espelha o formulário "Necessário" do Traccar:
 * Nome*, Identificador*, CPF/CNPJ do pagador*, Nº Nota, Chassi*. O resto é opcional ("Extra").
 */
export const motoCreateSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome').max(80),
  imeiRastreador: imeiSchema,
  cpfCnpjPagador: cpfCnpjSchema,
  numeroNota: z.string().trim().max(40).optional(),
  chassi: vinSchema,
  numeroMotor: z.string().trim().min(3).max(40).transform((s) => s.toUpperCase()).optional(),
  modelo: z.string().trim().max(80).optional(),
  marca: z.string().trim().max(80).optional(),
  cor: z.string().trim().max(40).optional(),
  ano: z.number().int().min(2000).max(2100).optional(),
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
  .extend({ numeroMotor: z.string().trim().min(3).max(40).transform((s) => s.toUpperCase()).nullable().optional() })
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
  /** Busca parcial por nome, chassi, identificador, motor ou CPF/CNPJ. */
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
  nome: z.string(),
  chassi: z.string(),
  cpfCnpjPagador: z.string().nullable(),
  numeroNota: z.string().nullable(),
  numeroMotor: z.string().nullable(),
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

/** Dispositivo do rastreador (Traccar) para importar como moto. */
export const dispositivoRastreadorSchema = z.object({
  deviceId: z.number().int(),
  /** Identificador no rastreador = `imeiRastreador` da moto. */
  uniqueId: z.string(),
  nome: z.string(),
  online: z.boolean(),
  ultimaAtualizacao: z.date().nullable(),
  modelo: z.string().nullable(),
  desativado: z.boolean(),
  /** Moto desta empresa que já usa esse identificador (null = disponível para importar). */
  motoId: z.string().nullable(),
});
export type DispositivoRastreador = z.infer<typeof dispositivoRastreadorSchema>;

export const dispositivosRastreadorResponseSchema = z.object({
  provedor: z.string(),
  dispositivos: z.array(dispositivoRastreadorSchema),
});
export type DispositivosRastreadorResponse = z.infer<typeof dispositivosRastreadorResponseSchema>;
