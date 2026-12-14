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
  /** Aviso ao cliente antes do fim da locação (push + WhatsApp). */
  avisoTerminoMinutos: z.number().int().min(5).max(720).default(20),
  /** Bloqueia a moto quando a locação vence sem renovação paga (sempre com a moto parada). */
  bloqueioAoVencer: z.boolean().default(true),
  /** Minutos depois do fim da locação até pedir o bloqueio. */
  toleranciaVencimentoMinutos: z.number().int().min(0).max(1440).default(0),
  /** Distância do ponto de retirada em que a moto conta como "chegou para devolução". */
  raioDevolucaoMetros: z.number().int().min(30).max(2000).default(150),
  /** Depois da vistoria de entrega a moto fica bloqueada até o cliente ler o QR Code dela no app. */
  checkinQrCode: z.boolean().default(true),
  /** Distância máxima (m) entre o celular e a última posição da moto para aceitar o check-in. */
  raioCheckinMetros: z.number().int().min(50).max(5000).default(300),
});
export type TenantConfiguracoes = z.infer<typeof tenantConfiguracoesSchema>;

export const TENANT_CONFIG_PADRAO: TenantConfiguracoes = tenantConfiguracoesSchema.parse({});

export function lerConfiguracoesTenant(valor: unknown): TenantConfiguracoes {
  const r = tenantConfiguracoesSchema.safeParse(valor ?? {});
  return r.success ? r.data : TENANT_CONFIG_PADRAO;
}
