import { cores } from './theme';

export const ROTULO_STATUS: Record<string, [string, string]> = {
  ATIVA: ['Ativa', cores.verde],
  VENCENDO: ['Vencendo', cores.amarelo],
  ATRASADA: ['Pagamento atrasado', cores.vermelho],
  BLOQUEADA: ['Bloqueada', cores.vermelho],
  VENCIDA: ['Vencida', cores.vermelho],
  PENDENTE_ASSINATURA: ['Assine o contrato', cores.amarelo],
  PENDENTE_VISTORIA: ['Aguardando retirada', cores.azul],
  AGUARDANDO_CHECKIN: ['Pronta para liberar', cores.azul],
  PENDENTE_PAGAMENTO: ['Aguardando pagamento', cores.amarelo],
  PENDENTE: ['Pendente', cores.amarelo],
  ATRASADO: ['Atrasado', cores.vermelho],
  PAGO: ['Pago', cores.verde],
  ESTORNADO: ['Estornado', cores.muted],
  CANCELADO: ['Cancelado', cores.muted],
  ABERTO: ['Aberto', cores.amarelo],
  EM_ATENDIMENTO: ['Em atendimento', cores.azul],
  RESOLVIDO: ['Resolvido', cores.verde],
  ASSINADO: ['Assinado', cores.verde],
  AGUARDANDO_PAGAMENTO: ['Aguardando pagamento', cores.amarelo],
  CONFIRMADA: ['Reserva confirmada', cores.verde],
};
export const status = (v: string): [string, string] => ROTULO_STATUS[v] ?? [v.replace(/_/g, ' ').toLowerCase(), cores.muted];
