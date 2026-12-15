import { z } from 'zod';

export const idSchema = z.string().min(1);

/**
 * Booleano vindo da query string. `z.coerce.boolean()` trata "false" como true
 * (qualquer texto não vazio vira true); aqui só "true"/"1" são verdadeiros.
 */
export const booleanoQuery = z.preprocess((v) => {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return v;
}, z.boolean());
export const idParamSchema = z.object({ id: idSchema });

export const paginacaoQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginacaoQuery = z.infer<typeof paginacaoQuerySchema>;

export function paginado<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    data: z.array(item),
    meta: z.object({
      page: z.number().int(),
      pageSize: z.number().int(),
      total: z.number().int(),
      totalPages: z.number().int(),
    }),
  });
}

/** Formato padrão de erro: `{ error: { code, message, details } }`. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/** Valor monetário em centavos (inteiro, não-negativo). */
export const centavosSchema = z.number().int().nonnegative();
