import { Selo, type TomSelo } from './ui';

/** Situação escrita para o locatário (diferente dos rótulos da equipe no painel). */
const MAPA: Record<string, [string, TomSelo]> = {
  ATIVA: ['Ativa', 'verde'],
  VENCENDO: ['Vencendo', 'amarelo'],
  ATRASADA: ['Pagamento atrasado', 'vermelho'],
  BLOQUEADA: ['Bloqueada', 'vermelho'],
  VENCIDA: ['Vencida', 'vermelho'],
  PENDENTE_ASSINATURA: ['Assine o contrato', 'amarelo'],
  PENDENTE_VISTORIA: ['Aguardando retirada', 'azul'],
  AGUARDANDO_CHECKIN: ['Pronta para liberar', 'azul'],
  PENDENTE_PAGAMENTO: ['Aguardando pagamento', 'amarelo'],
  PENDENTE: ['Pendente', 'amarelo'],
  ATRASADO: ['Atrasado', 'vermelho'],
  PAGO: ['Pago', 'verde'],
  ESTORNADO: ['Estornado', 'neutro'],
  CANCELADO: ['Cancelado', 'neutro'],
  ABERTO: ['Aberto', 'amarelo'],
  EM_ATENDIMENTO: ['Em atendimento', 'azul'],
  RESOLVIDO: ['Resolvido', 'verde'],
  ENCERRADO: ['Encerrado', 'neutro'],
  ASSINADO: ['Assinado', 'verde'],
  AGUARDANDO_PAGAMENTO: ['Aguardando pagamento', 'amarelo'],
  CONFIRMADA: ['Reserva confirmada', 'verde'],
  CONVERTIDA: ['Virou locação', 'azul'],
  EXPIRADA: ['Reserva expirada', 'neutro'],
  CANCELADA: ['Cancelada', 'neutro'],
  ENCERRADA: ['Encerrada', 'neutro'],
  EM_ANALISE: ['Em análise', 'azul'],
  APROVADO: ['Aprovado', 'verde'],
  REPROVADO: ['Reprovado', 'vermelho'],
  PENDENTE_DOCUMENTOS: ['Falta a selfie', 'amarelo'],
};

export function rotuloCliente(v: string): [string, TomSelo] {
  const conhecido = MAPA[v];
  if (conhecido) return conhecido;
  const t = v.replace(/_/g, ' ').toLowerCase();
  return [t.charAt(0).toUpperCase() + t.slice(1), 'neutro'];
}

export function StatusCliente({ valor }: { valor: string }) {
  const [t, tom] = rotuloCliente(valor);
  return <Selo tom={tom}>{t}</Selo>;
}
