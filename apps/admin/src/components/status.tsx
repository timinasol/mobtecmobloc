import { Badge, type Tom } from './ui/primitives';

const MAPA: Record<string, [string, Tom]> = {
  DISPONIVEL: ['Disponível', 'verde'],
  RESERVADA: ['Reservada', 'amarelo'],
  LOCADA: ['Locada', 'azul'],
  MANUTENCAO: ['Manutenção', 'amarelo'],
  BLOQUEADA: ['Bloqueada', 'vermelho'],
  SINISTRADA: ['Sinistrada', 'vermelho'],
  INATIVA: ['Inativa', 'neutro'],
  PENDENTE_ASSINATURA: ['Aguard. assinatura', 'amarelo'],
  PENDENTE_VISTORIA: ['Aguard. vistoria', 'amarelo'],
  PENDENTE_PAGAMENTO: ['Aguard. pagamento', 'amarelo'],
  AGUARDANDO_CHECKIN: ['Aguardando check-in', 'azul'],
  LOCACAO_VENCIDA: ['Locação vencida', 'vermelho'],
  DEVOLUCAO_NO_PONTO: ['No ponto de devolução', 'verde'],
  LOCACAO_APP: ['Pelo app', 'azul'],
  PAGAMENTO_INFORMADO: ['PIX para conferir', 'amarelo'],
  CLIENTE_NOVO: ['Cliente novo', 'azul'],
  KYC_PENDENTE: ['Cadastro para aprovar', 'amarelo'],
  RESERVA_NOVA: ['Reserva', 'azul'],
  LOCACAO_NOVA: ['Locação aberta', 'azul'],
  CONTRATO_ASSINADO: ['Contrato assinado', 'verde'],
  PAGAMENTO_RECEBIDO: ['Pagamento recebido', 'verde'],
  MOTO_LIBERADA: ['Moto liberada', 'verde'],
  ATIVA: ['Ativa', 'verde'],
  VENCIDA: ['Vencida', 'vermelho'],
  ENCERRADA: ['Encerrada', 'neutro'],
  CANCELADA: ['Cancelada', 'neutro'],
  PENDENTE: ['Pendente', 'amarelo'],
  PAGO: ['Pago', 'verde'],
  ATRASADO: ['Atrasado', 'vermelho'],
  ESTORNADO: ['Estornado', 'neutro'],
  CANCELADO: ['Cancelado', 'neutro'],
  EM_ANALISE: ['Em análise', 'azul'],
  APROVADO: ['Aprovado', 'verde'],
  REPROVADO: ['Reprovado', 'vermelho'],
  AGUARDANDO_PAGAMENTO: ['Aguard. pagamento', 'amarelo'],
  CONFIRMADA: ['Confirmada', 'verde'],
  CONVERTIDA: ['Convertida', 'azul'],
  EXPIRADA: ['Expirada', 'neutro'],
  ENVIADO: ['Enviado', 'verde'],
  CONFIRMADO: ['Confirmado', 'verde'],
  FALHOU: ['Falhou', 'vermelho'],
  AGENDADO: ['Agendado', 'amarelo'],
  ABERTA: ['Aberta', 'amarelo'],
  EM_ANDAMENTO: ['Em andamento', 'azul'],
  CONCLUIDA: ['Concluída', 'verde'],
  ABERTO: ['Aberto', 'amarelo'],
  EM_ATENDIMENTO: ['Em atendimento', 'azul'],
  RESOLVIDO: ['Resolvido', 'verde'],
  ENCERRADO: ['Encerrado', 'neutro'],
  ASSINADO: ['Assinado', 'verde'],
  CRITICO: ['Crítico', 'vermelho'],
  ATENCAO: ['Atenção', 'amarelo'],
  INFO: ['Info', 'azul'],
};

export function Status({ valor }: { valor: string | null | undefined }) {
  if (!valor) return <Badge>—</Badge>;
  const [rotulo, tom] = MAPA[valor] ?? [valor.replace(/_/g, ' ').toLowerCase(), 'neutro'];
  return <Badge tom={tom}>{rotulo}</Badge>;
}

export function Bateria({ valor }: { valor: number | null | undefined }) {
  if (valor === null || valor === undefined) return <span className="text-muted">—</span>;
  const cor = valor < 20 ? 'bg-danger' : valor < 50 ? 'bg-brand-yellow' : 'bg-success';
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-2 w-12 overflow-hidden rounded-full bg-slate-200"><span className={`block h-full ${cor}`} style={{ width: `${valor}%` }} /></span>
      <span className="tabular-nums">{valor}%</span>
    </span>
  );
}
