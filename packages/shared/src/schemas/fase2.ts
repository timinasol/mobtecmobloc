import { z } from 'zod';
import { Role, StatusKyc, StatusPagamento, TipoDocumento, TipoPagamento, TipoPlano } from '../enums';
import { isCpfValido, normalizarCpf } from '../cpf';
import { FORMAS_BALCAO, FORMAS_ONLINE, parteRecebimentoSchema } from '../recebimento';
import { booleanoQuery, paginacaoQuerySchema } from './common';

export const cpfSchema = z
  .string()
  .transform(normalizarCpf)
  .refine(isCpfValido, { message: 'CPF inválido' });

export const senhaSchema = z.string().min(8, 'A senha deve ter ao menos 8 caracteres').max(128);

// ─── Usuários (RBAC) ───
export const usuarioCreateSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  cpf: cpfSchema.optional(),
  telefone: z.string().trim().max(20).optional(),
  senha: senhaSchema,
  role: z.nativeEnum(Role).refine((r) => r !== 'CLIENTE', 'Use o cadastro de clientes para CLIENTE'),
});
export const usuarioUpdateSchema = z
  .object({
    nome: z.string().trim().min(2).max(120),
    telefone: z.string().trim().max(20).nullable(),
    role: z.nativeEnum(Role),
    ativo: z.boolean(),
    senha: senhaSchema,
  })
  .partial();
export const usuarioListQuerySchema = paginacaoQuerySchema.extend({
  role: z.nativeEnum(Role).optional(),
  busca: z.string().trim().optional(),
});

// ─── Cadastro do cliente (app) ───
export const enderecoSchema = z.object({
  cep: z.string().regex(/^\d{5}-?\d{3}$/, 'CEP inválido').transform((s) => s.replace('-', '')),
  logradouro: z.string().trim().min(2),
  numero: z.string().trim().min(1),
  complemento: z.string().trim().optional(),
  bairro: z.string().trim().min(2),
  cidade: z.string().trim().min(2),
  uf: z.string().trim().length(2).transform((s) => s.toUpperCase()),
});

export const cadastroClienteSchema = z.object({
  tenantSlug: z.string().trim().min(2),
  nome: z.string().trim().min(3).max(120),
  email: z.string().trim().toLowerCase().email(),
  cpf: cpfSchema,
  telefone: z.string().trim().min(10).max(20),
  senha: senhaSchema,
  dataNascimento: z.coerce.date(),
  endereco: enderecoSchema,
  cnhNumero: z.string().trim().max(20).optional(),
  cnhValidade: z.coerce.date().optional(),
  aceiteTermos: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar os termos' }) }),
  termosVersao: z.string().default('2026-12'),
});
export type CadastroClienteInput = z.infer<typeof cadastroClienteSchema>;

/**
 * Cadastro feito pela equipe no painel (atendimento presencial/telefone). O cliente define
 * a própria senha pelo link de primeiro acesso; o consentimento LGPD é declarado pela equipe.
 */
export const clienteCadastroPainelSchema = z.object({
  nome: z.string().trim().min(3, 'Informe o nome completo').max(120),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  cpf: cpfSchema,
  telefone: z.string().trim().min(10, 'Telefone com DDD').max(20),
  dataNascimento: z.coerce.date(),
  endereco: enderecoSchema.optional(),
  cnhNumero: z.string().trim().max(20).optional(),
  cnhValidade: z.coerce.date().optional(),
  consentimentoPresencial: z.literal(true, { errorMap: () => ({ message: 'Confirme que o cliente autorizou o uso dos dados (LGPD)' }) }),
  termosVersao: z.string().default('2026-12'),
  /** Envia por e-mail/WhatsApp o link para o cliente criar a senha do app. */
  enviarAcesso: z.boolean().default(true),
});
export type ClienteCadastroPainelInput = z.infer<typeof clienteCadastroPainelSchema>;

export const recuperarSenhaSchema = z.object({ tenantSlug: z.string().min(2), login: z.string().min(3) });
export const redefinirSenhaSchema = z.object({ token: z.string().min(10), senha: senhaSchema });
export const trocarSenhaSchema = z.object({ senhaAtual: z.string().min(1), novaSenha: senhaSchema });

export const perfilUpdateSchema = z
  .object({
    nome: z.string().trim().min(3).max(120),
    telefone: z.string().trim().min(10).max(20),
    endereco: enderecoSchema,
  })
  .partial();

// ─── KYC ───
export const kycDecisaoSchema = z
  .object({
    decisao: z.enum(['APROVADO', 'REPROVADO']),
    motivo: z.string().trim().min(3).max(500).optional(),
    score: z.number().int().min(0).max(1000).optional(),
  })
  .refine((d) => d.decisao === 'APROVADO' || !!d.motivo, { message: 'Motivo obrigatório ao reprovar', path: ['motivo'] });
export const listaRestritivaSchema = z.object({ restrito: z.boolean(), motivo: z.string().trim().min(3).max(500) });
export const clienteListQuerySchema = paginacaoQuerySchema.extend({
  statusKyc: z.nativeEnum(StatusKyc).optional(),
  busca: z.string().trim().optional(),
  listaRestritiva: booleanoQuery.optional(),
});
export const documentoTipoSchema = z.nativeEnum(TipoDocumento);

/**
 * Documentos que verificam a identidade no cadastro feito pela equipe no painel (cliente presente).
 * Enviar um deles aprova o KYC na hora: a conferência presencial substitui a análise.
 */
export const DOCUMENTOS_IDENTIDADE = ['SELFIE', 'CNH', 'RG_FRENTE'] as const satisfies readonly TipoDocumento[];
export type DocumentoIdentidade = (typeof DOCUMENTOS_IDENTIDADE)[number];
export const isDocumentoIdentidade = (tipo: string): tipo is DocumentoIdentidade => (DOCUMENTOS_IDENTIDADE as readonly string[]).includes(tipo);

// ─── Planos ───
export const planoCreateSchema = z.object({
  nome: z.string().trim().min(2).max(80),
  tipo: z.nativeEnum(TipoPlano),
  duracaoDias: z.number().int().min(1).max(366),
  /** Plano por horas (ex.: 4 h): quando preenchido, vale mais que `duracaoDias`. */
  duracaoHoras: z.number().int().min(1).max(720).nullable().optional(),
  valorCentavos: z.number().int().min(0),
  caucaoCentavos: z.number().int().min(0).default(0),
  franquiaKm: z.number().int().min(1).nullable().optional(),
  ativo: z.boolean().default(true),
  /** false: plano só da equipe (balcão, parcerias); o cliente não vê nem escolhe pela Área do cliente. */
  visivelCliente: z.boolean().default(true),
  /** Plano exclusivo de um convênio (ex.: hóspedes do hotel parceiro). */
  convenioId: z.string().nullable().optional(),
});
export const planoUpdateSchema = planoCreateSchema.partial();

// ─── Pagamentos ───
export const cobrarSchema = z
  .object({
    metodo: z.enum(FORMAS_ONLINE),
    /** Token gerado no app/painel com a chave PÚBLICA do gateway (o número do cartão nunca chega à API). */
    cardToken: z.string().min(5).optional(),
    cartaoId: z.string().optional(),
    salvarCartao: z.boolean().default(false),
    parcelas: z.number().int().min(1).max(12).default(1),
  })
  .refine((c) => c.metodo !== 'CARTAO' || c.cardToken || c.cartaoId, {
    message: 'Informe cardToken ou cartaoId para pagamento com cartão',
    path: ['cardToken'],
  });
export type CobrarInput = z.infer<typeof cobrarSchema>;

/**
 * Recebimento no balcão. Use `partes` (uma ou várias formas: dinheiro com troco, PIX, cartão de
 * crédito/débito com parcelas). `metodo` sozinho continua aceito para uma forma só (valor cheio).
 * Total diferente do devido (desconto, por exemplo) exige observação.
 */
export const baixaManualSchema = z
  .object({
    partes: z.array(parteRecebimentoSchema).min(1).max(5).optional(),
    metodo: z.enum(FORMAS_BALCAO).optional(),
    valorPagoCentavos: z.number().int().min(1).optional(),
    pagoEm: z.coerce.date().optional(),
    observacao: z.string().trim().max(500).optional(),
  })
  .refine((b) => !!b.partes?.length || !!b.metodo, { message: 'Informe como o cliente pagou', path: ['partes'] })
  .refine((b) => !b.observacao || b.observacao.length >= 3, { message: 'Observação muito curta', path: ['observacao'] });
export type BaixaManualInput = z.infer<typeof baixaManualSchema>;
export const estornoSchema = z.object({ motivo: z.string().trim().min(3).max(500), valorCentavos: z.number().int().min(1).optional() });
export const pagamentoAvulsoSchema = z.object({
  locacaoId: z.string(),
  tipo: z.nativeEnum(TipoPagamento),
  descricao: z.string().trim().min(3).max(200),
  valorCentavos: z.number().int().min(1),
  vencimento: z.coerce.date(),
  metodo: z.enum(['PIX', 'CARTAO', 'DINHEIRO']).default('PIX'),
});
export const pagamentoListQuerySchema = paginacaoQuerySchema.extend({
  status: z.nativeEnum(StatusPagamento).optional(),
  /** ABERTOS = pendentes + atrasados (o que falta receber); PIX_INFORMADO = em aberto com aviso de PIX do cliente. */
  situacao: z.enum(['ABERTOS', 'PIX_INFORMADO']).optional(),
  /** Nome, CPF ou telefone do cliente. */
  busca: z.string().trim().max(80).optional(),
  tipo: z.nativeEnum(TipoPagamento).optional(),
  locacaoId: z.string().optional(),
  clienteId: z.string().optional(),
  vencimentoDe: z.coerce.date().optional(),
  vencimentoAte: z.coerce.date().optional(),
});
export const configuracoesUpdateSchema = z
  .object({
    toleranciaHoras: z.number().int().min(0).max(720),
    reservaHoras: z.number().int().min(1).max(720),
    bateriaMinima: z.number().int().min(0).max(100),
    rastreadorOnlineHoras: z.number().int().min(1).max(720),
    lembretesDiasAntes: z.array(z.number().int().min(0).max(10)).max(5),
    bloqueioAutomatico: z.boolean(),
    slaChamadoHoras: z.number().int().min(1).max(168),
    pixExpiraHoras: z.number().int().min(1).max(720),
    kycAutomaticoApp: z.boolean(),
    avisoTerminoMinutos: z.number().int().min(5).max(720),
    bloqueioAoVencer: z.boolean(),
    toleranciaVencimentoMinutos: z.number().int().min(0).max(1440),
    raioDevolucaoMetros: z.number().int().min(30).max(2000),
    checkinQrCode: z.boolean(),
    liberacaoMoto: z.enum(['EQUIPE', 'CLIENTE']),
    raioCheckinMetros: z.number().int().min(50).max(5000),
    contratoRazaoSocial: z.string().trim().max(200),
    contratoEndereco: z.string().trim().max(300),
    contratoCidade: z.string().trim().max(100),
    contratoContato: z.string().trim().max(200),
    contratoValorReposicaoCentavos: z.number().int().min(0).max(100_000_000),
    contratoLimiteRoubo: z.string().trim().max(200),
    reservaAppMinutos: z.number().int().min(10).max(240),
    pixChave: z.string().trim().max(77),
    pixRecebedor: z.string().trim().max(25),
    pixCidade: z.string().trim().max(15),
    caucaoPadraoCentavos: z.number().int().min(0).max(10_000_000),
  })
  .partial();

// ─── Convênios (planos exclusivos de parceiros, ex.: hóspedes de hotel) ───
export const convenioCreateSchema = z.object({
  nome: z.string().trim().min(2).max(80),
  descricao: z.string().trim().max(300).nullable().optional(),
  ativo: z.boolean().default(true),
});
export const convenioUpdateSchema = convenioCreateSchema.partial();

/** Código de hóspede gerado no painel: vale até o check-out e libera os planos do convênio uma vez. */
export const codigoConvenioCreateSchema = z.object({
  /** Fim da validade (check-out do hóspede). */
  validoAte: z.coerce.date(),
  referencia: z.string().trim().max(80).nullable().optional(),
  quantidade: z.number().int().min(1).max(50).default(1),
});

/** Liberação direta pela equipe na ficha do cliente. */
export const liberarConvenioSchema = z.object({
  convenioId: z.string().min(1),
  validoAte: z.coerce.date(),
});

export const resgatarCodigoConvenioSchema = z.object({
  codigo: z.string().trim().min(4).max(20),
});

/** Caução padrão: valor e planos que passam a exigir caução (os demais ficam sem). */
export const caucaoPlanosSchema = z.object({
  valorCentavos: z.number().int().min(0).max(10_000_000),
  planoIds: z.array(z.string()).max(200),
});
