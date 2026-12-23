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
  /**
   * Quem libera a moto lendo o QR Code dela depois da vistoria de entrega:
   * EQUIPE = só um usuário com a permissão "Liberar a moto lendo o QR" (no passo a passo da vistoria);
   * CLIENTE = o próprio cliente no app (check-in).
   */
  liberacaoMoto: z.enum(['EQUIPE', 'CLIENTE']).default('EQUIPE'),
  /** Distância máxima (m) entre o celular e a última posição da moto para aceitar o check-in. */
  raioCheckinMetros: z.number().int().min(50).max(5000).default(300),
  /** Dados da locadora no contrato (Configurações → Contrato). Vazios: usa o nome e o CNPJ da empresa. */
  contratoRazaoSocial: z.string().max(200).default(''),
  contratoEndereco: z.string().max(300).default(''),
  /** Comarca do foro e local da assinatura, ex.: "Araguari/MG". */
  contratoCidade: z.string().max(100).default(''),
  /** Telefone, WhatsApp ou e-mail de suporte (Anexo I). */
  contratoContato: z.string().max(200).default(''),
  /** Valor de reposição do equipamento (Anexo I), em centavos. */
  contratoValorReposicaoCentavos: z.number().int().min(0).default(1_099_900),
  /** Limite de responsabilidade do locatário em caso de roubo (cláusula 8.5). Vazio: a frase não entra. */
  contratoLimiteRoubo: z.string().max(200).default(''),
  /** Reserva feita pelo cliente no app: minutos para pagar e retirar a moto, senão a reserva cai. */
  reservaAppMinutos: z.number().int().min(10).max(240).default(30),
  /** Chave PIX de recebimento (QR "copia e cola" com o valor exato no app; a equipe confere e dá baixa). */
  pixChave: z.string().max(77).default('40.131.901/0001-37'),
  /** Nome do recebedor no QR PIX (até 25 letras). Vazio: razão social do contrato ou nome da empresa. */
  pixRecebedor: z.string().max(25).default(''),
  /** Cidade do recebedor no QR PIX (até 15 letras). Vazio: cidade do contrato. */
  pixCidade: z.string().max(15).default(''),
  /** Valor da caução padrão, aplicado aos planos marcados como "com caução" (Planos → Caução). */
  caucaoPadraoCentavos: z.number().int().min(0).default(0),
});
export type TenantConfiguracoes = z.infer<typeof tenantConfiguracoesSchema>;

export const TENANT_CONFIG_PADRAO: TenantConfiguracoes = tenantConfiguracoesSchema.parse({});

export function lerConfiguracoesTenant(valor: unknown): TenantConfiguracoes {
  const r = tenantConfiguracoesSchema.safeParse(valor ?? {});
  return r.success ? r.data : TENANT_CONFIG_PADRAO;
}
