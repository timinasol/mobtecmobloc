/** DTOs internos do gateway de pagamento — independentes do provedor. */

export type MetodoCobranca = 'PIX' | 'BOLETO' | 'CARTAO'; // BOLETO: legado, a API não oferece mais
export type StatusCobranca = 'PENDENTE' | 'PAGO' | 'FALHOU' | 'ESTORNADO' | 'CANCELADO' | 'PROCESSANDO';

export interface ClienteGateway {
  referencia: string; // nosso userId
  nome: string;
  email: string;
  cpf: string;
  telefone?: string | null;
  endereco?: {
    logradouro: string;
    numero: string;
    complemento?: string | null;
    bairro: string;
    cidade: string;
    uf: string;
    cep: string;
  } | null;
}

export interface CriarCobrancaInput {
  referencia: string; // nosso pagamentoId (idempotência)
  valorCentavos: number;
  descricao: string;
  metodo: MetodoCobranca;
  cliente: ClienteGateway;
  gatewayCustomerId?: string | null;
  vencimento: Date; // boleto
  pixExpiraEmSegundos?: number;
  cardToken?: string;
  gatewayCardId?: string;
  parcelas?: number;
  metadata?: Record<string, string>;
}

export interface CobrancaCriada {
  gatewayOrderId: string;
  gatewayChargeId: string | null;
  status: StatusCobranca;
  pix?: { qrCode: string; qrCodeUrl: string | null; expiraEm: Date | null };
  boleto?: { url: string | null; linhaDigitavel: string | null; pdf: string | null };
  cartao?: { bandeira?: string; ultimos4?: string; gatewayCardId?: string };
  mensagem?: string;
  raw: unknown;
}

export interface CartaoGateway {
  gatewayCardId: string;
  bandeira?: string;
  ultimos4?: string;
  validadeMes?: number;
  validadeAno?: number;
}

export interface EventoPagamento {
  /** ID do evento no gateway (idempotência). */
  eventId: string;
  tipo: string;
  gatewayOrderId: string | null;
  gatewayChargeId: string | null;
  status: StatusCobranca | null;
  valorPagoCentavos: number | null;
  pagoEm: Date | null;
  /** Nosso pagamentoId (vem do `code`/metadata). */
  referencia: string | null;
  raw: unknown;
}

export interface EstornoResultado {
  sucesso: boolean;
  status: StatusCobranca;
  mensagem?: string;
  raw: unknown;
}
