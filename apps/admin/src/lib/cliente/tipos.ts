import type { PontoRetirada } from '@/components/cliente/local-retirada';

export interface Me {
  nome: string;
  email: string;
  telefone: string | null;
  cpf?: string | null;
  clienteProfile: { statusKyc: string; motivoReprovacao: string | null } | null;
}

/** Moto como o cliente vê: `nome` = "Veículo Preto - Mobloc" (sem chassi, modelo ou nome interno). */
export interface MotoDisponivel {
  id: string;
  nome: string;
  cor: string | null;
  autonomiaKm: number | null;
  potenciaW: number | null;
  bateriaAtual: number | null;
  valorDiariaRefCentavos: number | null;
  fotos: Array<{ url?: string }>;
  pontoRetirada: PontoRetirada | null;
}

export interface Plano {
  id: string;
  nome: string;
  duracaoDias: number;
  duracaoHoras: number | null;
  valorCentavos: number;
  caucaoCentavos: number;
  franquiaKm: number | null;
  /** Plano exclusivo de um convênio (ex.: hóspedes do Palace Hotel). */
  convenio?: { id: string; nome: string } | null;
}

export interface Fatura {
  id: string;
  tipo: string;
  descricao: string | null;
  valorCentavos: number;
  vencimento: string;
  status: string;
  metodo: string;
  pagoEm: string | null;
  pixQrCode: string | null;
  cobrancaExpiraEm: string | null;
  /** Cliente tocou em "Já paguei" (PIX pela chave): a equipe confere e dá baixa. */
  informadoPagoEm?: string | null;
}
