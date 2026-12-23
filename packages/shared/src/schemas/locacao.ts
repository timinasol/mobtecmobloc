import { z } from 'zod';
import { StatusLocacao, StatusPagamento, MetodoPagamento, TipoPagamento } from '../enums';
import { paginacaoQuerySchema, paginado } from './common';

export const locacaoCreateSchema = z.object({
  clienteId: z.string().min(1),
  motoId: z.string().min(1),
  planoId: z.string().min(1),
  /** Padrão: agora. */
  dataInicio: z.coerce.date().optional(),
  metodoPagamento: z.enum(['PIX', 'CARTAO', 'DINHEIRO']).default('PIX'),
  observacoes: z.string().max(2000).optional(),
});
export type LocacaoCreateInput = z.infer<typeof locacaoCreateSchema>;

export const locacaoRenovarSchema = z.object({
  /** Padrão: mesmo plano da locação de origem. */
  planoId: z.string().min(1).optional(),
  metodoPagamento: z.enum(['PIX', 'CARTAO', 'DINHEIRO']).default('PIX'),
  observacoes: z.string().max(2000).optional(),
});
export type LocacaoRenovarInput = z.infer<typeof locacaoRenovarSchema>;

/** Edição pela equipe: datas, valores e observações (só observações em locação encerrada ou cancelada). */
export const locacaoUpdateSchema = z
  .object({
    dataInicio: z.coerce.date(),
    dataFim: z.coerce.date(),
    valorCentavos: z.number().int().min(0),
    caucaoCentavos: z.number().int().min(0),
    observacoes: z.string().trim().max(2000).nullable(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, { message: 'Envie ao menos um campo' });
export type LocacaoUpdateInput = z.infer<typeof locacaoUpdateSchema>;

export const locacaoListQuerySchema = paginacaoQuerySchema.extend({
  status: z.nativeEnum(StatusLocacao).optional(),
  statusPagamento: z.nativeEnum(StatusPagamento).optional(),
  clienteId: z.string().optional(),
  motoId: z.string().optional(),
});
export type LocacaoListQuery = z.infer<typeof locacaoListQuerySchema>;

export const pagamentoResponseSchema = z.object({
  id: z.string(),
  locacaoId: z.string().nullable(),
  reservaId: z.string().nullable().optional(),
  tipo: z.nativeEnum(TipoPagamento).optional(),
  descricao: z.string().nullable().optional(),
  valorCentavos: z.number().int(),
  valorPagoCentavos: z.number().int().nullable().optional(),
  vencimento: z.date(),
  pagoEm: z.date().nullable(),
  metodo: z.nativeEnum(MetodoPagamento),
  status: z.nativeEnum(StatusPagamento),
  pixQrCode: z.string().nullable().optional(),
  pixQrCodeUrl: z.string().nullable().optional(),
  boletoUrl: z.string().nullable().optional(),
  boletoLinhaDigitavel: z.string().nullable().optional(),
  cobrancaExpiraEm: z.date().nullable().optional(),
  estornadoEm: z.date().nullable().optional(),
  observacao: z.string().nullable().optional(),
  partes: z
    .array(z.object({ metodo: z.nativeEnum(MetodoPagamento), valorCentavos: z.number().int(), tipoCartao: z.enum(['CREDITO', 'DEBITO']).nullable(), parcelas: z.number().int().nullable(), bandeira: z.string().nullable(), autorizacao: z.string().nullable(), trocoCentavos: z.number().int().nullable() }))
    .optional(),
  createdAt: z.date().optional(),
});
export type PagamentoResponse = z.infer<typeof pagamentoResponseSchema>;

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
  checkinEm: z.date().nullable().optional(),
  observacoes: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  pagamentos: z.array(pagamentoResponseSchema).optional(),
  cliente: z.object({ id: z.string(), nome: z.string(), cpf: z.string().nullable(), telefone: z.string().nullable() }).optional(),
  moto: z.object({ id: z.string(), nome: z.string(), chassi: z.string(), modelo: z.string(), cor: z.string(), bloqueada: z.boolean(), status: z.string() }).optional(),
  plano: z.object({ id: z.string(), nome: z.string(), tipo: z.string() }).optional(),
  contratos: z.array(z.object({ id: z.string(), tipo: z.string(), status: z.string(), assinadoEm: z.date().nullable(), provedorAssinatura: z.string().optional(), statusExterno: z.string().nullable().optional() })).optional(),
  pagamentosAEstornar: z.array(z.string()).optional(),
});
export type LocacaoResponse = z.infer<typeof locacaoResponseSchema>;

export const locacaoListResponseSchema = paginado(locacaoResponseSchema);
