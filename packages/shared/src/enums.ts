/**
 * Enums de domínio. Os valores espelham exatamente os enums do Prisma
 * (apps/api/prisma/schema.prisma) — mantenha os dois em sincronia.
 */
export const Role = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  FINANCEIRO: 'FINANCEIRO',
  OPERACAO: 'OPERACAO',
  ATENDIMENTO: 'ATENDIMENTO',
  VISTORIADOR: 'VISTORIADOR',
  CLIENTE: 'CLIENTE',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const StatusMoto = {
  DISPONIVEL: 'DISPONIVEL',
  RESERVADA: 'RESERVADA',
  LOCADA: 'LOCADA',
  MANUTENCAO: 'MANUTENCAO',
  BLOQUEADA: 'BLOQUEADA',
  SINISTRADA: 'SINISTRADA',
  INATIVA: 'INATIVA',
} as const;
export type StatusMoto = (typeof StatusMoto)[keyof typeof StatusMoto];

export const TipoPlano = {
  DIARIO: 'DIARIO',
  SEMANAL: 'SEMANAL',
  QUINZENAL: 'QUINZENAL',
  MENSAL: 'MENSAL',
  PERSONALIZADO: 'PERSONALIZADO',
} as const;
export type TipoPlano = (typeof TipoPlano)[keyof typeof TipoPlano];

export const StatusLocacao = {
  PENDENTE_ASSINATURA: 'PENDENTE_ASSINATURA',
  PENDENTE_VISTORIA: 'PENDENTE_VISTORIA',
  ATIVA: 'ATIVA',
  VENCIDA: 'VENCIDA',
  ENCERRADA: 'ENCERRADA',
  CANCELADA: 'CANCELADA',
} as const;
export type StatusLocacao = (typeof StatusLocacao)[keyof typeof StatusLocacao];

export const StatusPagamento = {
  PENDENTE: 'PENDENTE',
  PAGO: 'PAGO',
  ATRASADO: 'ATRASADO',
  ESTORNADO: 'ESTORNADO',
  CANCELADO: 'CANCELADO',
} as const;
export type StatusPagamento = (typeof StatusPagamento)[keyof typeof StatusPagamento];

export const MetodoPagamento = {
  PIX: 'PIX',
  CARTAO: 'CARTAO',
  BOLETO: 'BOLETO',
  DINHEIRO: 'DINHEIRO',
} as const;
export type MetodoPagamento = (typeof MetodoPagamento)[keyof typeof MetodoPagamento];

export const TipoVistoria = { ENTREGA: 'ENTREGA', DEVOLUCAO: 'DEVOLUCAO' } as const;
export type TipoVistoria = (typeof TipoVistoria)[keyof typeof TipoVistoria];

export const TipoComando = { BLOQUEIO: 'BLOQUEIO', DESBLOQUEIO: 'DESBLOQUEIO' } as const;
export type TipoComando = (typeof TipoComando)[keyof typeof TipoComando];

export const OrigemComando = { SISTEMA: 'SISTEMA', USUARIO: 'USUARIO' } as const;
export type OrigemComando = (typeof OrigemComando)[keyof typeof OrigemComando];

export const StatusComando = {
  ENVIADO: 'ENVIADO',
  CONFIRMADO: 'CONFIRMADO',
  FALHOU: 'FALHOU',
  AGENDADO: 'AGENDADO',
} as const;
export type StatusComando = (typeof StatusComando)[keyof typeof StatusComando];

/** Perfis internos com acesso ao painel (todos exceto CLIENTE). */
export const ROLES_INTERNOS: readonly Role[] = [
  Role.SUPER_ADMIN,
  Role.ADMIN,
  Role.FINANCEIRO,
  Role.OPERACAO,
  Role.ATENDIMENTO,
  Role.VISTORIADOR,
];
