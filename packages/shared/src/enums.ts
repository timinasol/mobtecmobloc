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
  AGUARDANDO_CHECKIN: 'AGUARDANDO_CHECKIN',
  PENDENTE_PAGAMENTO: 'PENDENTE_PAGAMENTO',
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
  /** Legado: não é mais oferecido; fica só para o histórico. */
  BOLETO: 'BOLETO',
  DINHEIRO: 'DINHEIRO',
  /** Recebido com mais de uma forma (ver partes do pagamento). */
  MULTIPLO: 'MULTIPLO',
} as const;
export type MetodoPagamento = (typeof MetodoPagamento)[keyof typeof MetodoPagamento];

export const TipoCartao = { CREDITO: 'CREDITO', DEBITO: 'DEBITO' } as const;
export type TipoCartao = (typeof TipoCartao)[keyof typeof TipoCartao];

export const StatusCobrancaMaquininha = { AGUARDANDO: 'AGUARDANDO', PAGA: 'PAGA', CANCELADA: 'CANCELADA', EXPIRADA: 'EXPIRADA', ERRO: 'ERRO' } as const;
export type StatusCobrancaMaquininha = (typeof StatusCobrancaMaquininha)[keyof typeof StatusCobrancaMaquininha];

export const FormaMaquininha = { CREDITO: 'CREDITO', DEBITO: 'DEBITO', PIX: 'PIX' } as const;
export type FormaMaquininha = (typeof FormaMaquininha)[keyof typeof FormaMaquininha];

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

const e = <T extends string>(...v: T[]) => Object.fromEntries(v.map((k) => [k, k])) as { [K in T]: K };

export const TipoPagamento = e('LOCACAO', 'RENOVACAO', 'RESERVA', 'CAUCAO', 'MULTA', 'AVARIA', 'OUTRO');
export type TipoPagamento = keyof typeof TipoPagamento;
export const StatusKyc = e('PENDENTE', 'EM_ANALISE', 'APROVADO', 'REPROVADO');
export type StatusKyc = keyof typeof StatusKyc;
export const TipoDocumento = e('SELFIE', 'RG_FRENTE', 'RG_VERSO', 'CNH', 'COMPROVANTE_RESIDENCIA', 'BOLETIM_OCORRENCIA', 'OUTRO');
export type TipoDocumento = keyof typeof TipoDocumento;
export const StatusReserva = e('AGUARDANDO_PAGAMENTO', 'CONFIRMADA', 'CONVERTIDA', 'EXPIRADA', 'CANCELADA');
export type StatusReserva = keyof typeof StatusReserva;
export const TipoContrato = e('CONTRATO', 'ADITIVO');
export type TipoContrato = keyof typeof TipoContrato;
export const StatusContrato = e('PENDENTE', 'ASSINADO', 'CANCELADO');
export type StatusContrato = keyof typeof StatusContrato;
export const TipoGeofence = e('PERMITIDA', 'PATIO', 'PROIBIDA');
export type TipoGeofence = keyof typeof TipoGeofence;
export const AcaoGeofence = e('ALERTA', 'BLOQUEIO');
export type AcaoGeofence = keyof typeof AcaoGeofence;
export const TipoAlerta = e(
  'SAIDA_CERCA',
  'ENTRADA_AREA_PROIBIDA',
  'BATERIA_BAIXA',
  'RASTREADOR_OFFLINE',
  'MOVIMENTO_SEM_LOCACAO',
  'MOVIMENTO_COM_BLOQUEIO',
  'BLOQUEIO_PENDENTE',
  'INADIMPLENCIA',
  'VIOLACAO',
  'LOCACAO_VENCIDA',
  'DEVOLUCAO_NO_PONTO',
  'LOCACAO_APP',
  'PAGAMENTO_INFORMADO',
  'CLIENTE_NOVO',
  'KYC_PENDENTE',
  'RESERVA_NOVA',
  'LOCACAO_NOVA',
  'CONTRATO_ASSINADO',
  'PAGAMENTO_RECEBIDO',
  'MOTO_LIBERADA',
);
export type TipoAlerta = keyof typeof TipoAlerta;
export const SeveridadeAlerta = e('INFO', 'ATENCAO', 'CRITICO');
export type SeveridadeAlerta = keyof typeof SeveridadeAlerta;
export const TipoManutencao = e('PREVENTIVA', 'CORRETIVA');
export type TipoManutencao = keyof typeof TipoManutencao;
export const StatusManutencao = e('ABERTA', 'EM_ANDAMENTO', 'CONCLUIDA', 'CANCELADA');
export type StatusManutencao = keyof typeof StatusManutencao;
export const TipoSinistro = e('ROUBO', 'FURTO', 'ACIDENTE', 'INCENDIO', 'OUTRO');
export type TipoSinistro = keyof typeof TipoSinistro;
export const StatusSinistro = e('ABERTO', 'EM_ANALISE', 'ENCERRADO');
export type StatusSinistro = keyof typeof StatusSinistro;
export const CategoriaChamado = e('PNEU', 'BATERIA', 'PANE', 'ACIDENTE', 'ROUBO_FURTO', 'OUTRO');
export type CategoriaChamado = keyof typeof CategoriaChamado;
export const StatusChamado = e('ABERTO', 'EM_ATENDIMENTO', 'RESOLVIDO', 'CANCELADO');
export type StatusChamado = keyof typeof StatusChamado;
