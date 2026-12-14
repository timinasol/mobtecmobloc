import { z } from 'zod';

/** Configurações operacionais por tenant (coluna `Tenant.configuracoes`, Json). */
export const tenantConfiguracoesSchema = z.object({
  lembretesDiasAntes: z.array(z.number().int().min(0).max(10)).default([2, 0]),
  bloqueioAutomatico: z.boolean().default(true),
  slaChamadoHoras: z.number().int().min(1).default(4),
  pixExpiraHoras: z.number().int().min(1).default(24),
  toleranciaHoras: z.number().int().min(0).default(24),
  reservaHoras: z.number().int().min(1).default(24),
  bateriaMinima: z.number().int().min(0).max(100).default(20),
  rastreadorOnlineHoras: z.number().int().min(1).default(24),
  /** Cadastro feito pelo app que passou por todas as verificações (CPF, consentimento, selfie com prova de vida) entra aprovado. */
  kycAutomaticoApp: z.boolean().default(true),
});
export type TenantConfiguracoes = z.infer<typeof tenantConfiguracoesSchema>;

export const TENANT_CONFIG_PADRAO: TenantConfiguracoes = tenantConfiguracoesSchema.parse({});

export function lerConfiguracoesTenant(valor: unknown): TenantConfiguracoes {
  const r = tenantConfiguracoesSchema.safeParse(valor ?? {});
  return r.success ? r.data : TENANT_CONFIG_PADRAO;
}
