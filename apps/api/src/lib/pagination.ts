import type { PaginacaoQuery } from '@mobloc/shared';

export function toSkipTake({ page, pageSize }: PaginacaoQuery) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export function buildMeta({ page, pageSize }: PaginacaoQuery, total: number) {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
