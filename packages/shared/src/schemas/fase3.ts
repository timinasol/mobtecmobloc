import { z } from 'zod';
import { TipoContrato, TipoVistoria } from '../enums';
import { paginacaoQuerySchema } from './common';

export const reservaCreateSchema = z.object({
  motoId: z.string(),
  planoId: z.string(),
  /** Painel pode reservar em nome do cliente. No app, é o próprio usuário. */
  clienteId: z.string().optional(),
});

export const contratoTemplateCreateSchema = z.object({
  nome: z.string().trim().min(3).max(120),
  tipo: z.nativeEnum(TipoContrato).default('CONTRATO'),
  conteudo: z.string().min(50),
});

export const assinarContratoSchema = z.object({
  /** O app só libera o botão após rolar o contrato até o fim. */
  leituraCompleta: z.literal(true, { errorMap: () => ({ message: 'É preciso ler o contrato até o fim' }) }),
  aceite: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar os termos do contrato' }) }),
  /** PNG em base64 (data URL ou puro) do desenho da assinatura. */
  assinaturaBase64: z.string().min(100),
  selfieBase64: z.string().min(100).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  dispositivo: z.string().max(200).optional(),
});

export const checklistItemSchema = z.object({
  item: z.string().trim().min(2).transform((s) => s.toUpperCase()),
  ok: z.boolean(),
  observacao: z.string().trim().max(500).optional().nullable(),
});

export const vistoriaCreateSchema = z.object({
  locacaoId: z.string(),
  tipo: z.nativeEnum(TipoVistoria),
  chassiConferido: z.string().trim().min(5),
  checklistItens: z.array(checklistItemSchema).min(1),
  /** Fotos previamente enviadas via POST /uploads. */
  fotos: z.array(z.object({ storageKey: z.string(), posicao: z.string().trim().transform((s) => s.toUpperCase()) })).min(1),
  bateriaPercentual: z.number().int().min(0).max(100),
  hodometroKm: z.number().min(0),
  /** PNG base64 da assinatura do cliente na vistoria. */
  assinaturaClienteBase64: z.string().min(100),
  observacoes: z.string().max(2000).optional(),
  /** Somente devolução: valor cobrado por item avariado. */
  avarias: z
    .array(z.object({ item: z.string().trim().min(2), descricao: z.string().trim().min(3), valorCentavos: z.number().int().min(0) }))
    .default([]),
  /** Somente devolução: devolver a caução (descontadas avarias) ou reter. */
  devolverCaucao: z.boolean().default(true),
});
export type VistoriaCreateInput = z.infer<typeof vistoriaCreateSchema>;

export const vistoriaListQuerySchema = paginacaoQuerySchema.extend({
  motoId: z.string().optional(),
  locacaoId: z.string().optional(),
  tipo: z.nativeEnum(TipoVistoria).optional(),
});

export const encerrarLocacaoSchema = z.object({ motivo: z.string().trim().min(3).max(500) });
export const trocarMotoSchema = z.object({ novaMotoId: z.string(), motivo: z.string().trim().min(3).max(500) });
