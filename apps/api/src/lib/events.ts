import { EventEmitter } from 'node:events';

/**
 * Barramento de eventos de domínio dentro do processo. Serviços emitem; o plugin
 * de tempo real (Socket.IO) e as notificações escutam. Mantém os serviços
 * desacoplados de transporte.
 */
export interface DomainEvents {
  'moto.telemetria': { tenantId: string; motoId: string; lat: number; lng: number; speedKmh: number; ignition: boolean | null; bateria: number | null; fixTime: Date };
  'moto.atualizada': { tenantId: string; motoId: string };
  /** `autorId`: quem fez a ação (o painel dele não toca o som); `link`: tela do painel que resolve o alerta. */
  'alerta.criado': { tenantId: string; alertaId: string; tipo: string; motoId: string | null; mensagem: string; severidade: string; autorId?: string | null; link?: string | null };
  'chat.mensagem': { tenantId: string; clienteId: string; mensagem: { id: string; texto: string; deAtendente: boolean; autorId: string; criadaEm: Date; anexoKey: string | null } };
  'chamado.atualizado': { tenantId: string; chamadoId: string; clienteId: string; status: string };
  'pagamento.confirmado': { tenantId: string; pagamentoId: string; locacaoId: string | null; clienteId: string | null };
  'whatsapp.mensagem': { tenantId: string; telefone: string; mensagem: { id: string; texto: string; deMim: boolean; nome: string | null; tipo: string; enviadaEm: Date; clienteId: string | null } };
  'whatsapp.conexao': { tenantId: string; estado: 'conectado' | 'conectando' | 'desconectado' };
  'notificacao.criada': { tenantId: string; userId: string; notificacaoId: string; titulo: string };
}

export class EventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  emit<K extends keyof DomainEvents>(evento: K, payload: DomainEvents[K]): void {
    this.emitter.emit(evento, payload);
  }

  on<K extends keyof DomainEvents>(evento: K, handler: (payload: DomainEvents[K]) => void): () => void {
    this.emitter.on(evento, handler);
    return () => this.emitter.off(evento, handler);
  }
}
