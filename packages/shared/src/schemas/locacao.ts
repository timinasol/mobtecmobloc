import { z } from 'zod';
import { StatusLocacao, StatusPagamento, MetodoPagamento } from '../enums';
import { paginacaoQuerySchema, paginado } from './common';

export const locacaoCreateSchema = z.object({
  clienteId: z.string().min(1),
  motoId: z.string().min(1),
  planoId: z.string().min(1),
  /** Padrão: agora. */
  dataInicio: z.coerce.date().optional(),
  metodoPagamento: z.nativeEnum(MetodoPagamento).default('PIX'),
  observacoes: z.string().max(2000).optional(),
});
export type LocacaoCreateInput = z.infer<typeof locacaoCreateSchema>;

export const locacaoRenovarSchema = z.object({
  /** Padrão: mesmo plano da locação de origem. */
  planoId: z.string().min(1).optional(),
  metodoPagamento: z.nativeEnum(MetodoPagamento).default('PIX'),
  observacoes: z.string().max(2000).optional(),
});
export type LocacaoRenovarInput = z.infer<typeof locacaoRenovarSchema>;

export const locacaoListQuerySchema = paginacaoQuerySchema.extend({
  status: z.nativeEnum(StatusLocacao).optional(),
  statusPagamento: z.nativeEnum(StatusPagamento).optional(),
  clienteId: z.string().optional(),
  motoId: z.string().optional(),
});
export type LocacaoListQuery = z.infer<typeof locacaoListQuerySchema>;

export const pagamentoResponseSchema = z.object({
  id: z.string(),
  locacaoId: z.string(),
  valorCentavos: z.number().int(),
  vencimento: z.date(),
  pagoEm: z.date().nullable(),
  metodo: z.nativeEnum(MetodoPagamento),
  status: z.nativeEnum(StatusPagamento),
});

export const locacaoResponseSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  clienteId: z.string(),
  motoId: z.string(),
  planoId: z.string(),
  valorCentavos: z.number().int(),
  caucaoCentavos: z.number().int(),
  dataInicio: z.date(),
  dataFim: z.date(),
  status: z.nativeEnum(StatusLocacao),
  statusPagamento: z.nativeEnum(StatusPagamento),
  locacaoOrigemId: z.string().nullable(),
  observacoes: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  pagamentos: z.array(pagamentoResponseSchema).optional(),
});
export type LocacaoResponse = z.infer<typeof locacaoResponseSchema>;

export const locacaoListResponseSchema = paginado(locacaoResponseSchema);
