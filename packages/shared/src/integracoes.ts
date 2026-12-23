import { z } from 'zod';
import { validarTerminaisMaquininha } from './maquininha';

/**
 * Catálogo de integrações configuráveis pelo ADMIN da empresa (Configurações → Integrações).
 *
 * - `funcional: true`  → a chave salva no painel passa a valer na hora para a empresa (substitui o .env).
 * - `funcional: false` → por enquanto só guarda as credenciais (cifradas) e, se houver, testa a conexão;
 *   a sincronização de dados ainda será construída (TODO(integracao)).
 * - Campos `segredo` nunca voltam para o navegador: a API devolve só se estão preenchidos e os 4 últimos caracteres.
 */
/** Endereço da Evolution API dentro da rede do docker-compose de produção. */
export const EVOLUTION_URL_PADRAO = 'http://whatsapp:8080';

export const CATEGORIAS_INTEGRACAO = ['Rastreamento', 'Pagamentos', 'Bancos', 'ERP', 'Assinatura', 'Notificações'] as const;
export type CategoriaIntegracao = (typeof CATEGORIAS_INTEGRACAO)[number];

export interface CampoIntegracao {
  chave: string;
  rotulo: string;
  tipo: 'texto' | 'url' | 'segredo' | 'selecao' | 'numero';
  obrigatorio?: boolean;
  dica?: string;
  opcoes?: ReadonlyArray<{ valor: string; rotulo: string }>;
  padrao?: string;
}

export interface ProvedorIntegracao {
  id: string;
  nome: string;
  categoria: CategoriaIntegracao;
  descricao: string;
  funcional: boolean;
  testavel: boolean;
  /** Fora da tela de Integrações enquanto não estiver configurado (substituído por outro provedor). */
  oculto?: boolean;
  campos: readonly CampoIntegracao[];
}

const BANCOS = [
  { valor: 'inter', rotulo: 'Banco Inter' },
  { valor: 'sicoob', rotulo: 'Sicoob' },
  { valor: 'sicredi', rotulo: 'Sicredi' },
  { valor: 'itau', rotulo: 'Itaú' },
  { valor: 'bradesco', rotulo: 'Bradesco' },
  { valor: 'bb', rotulo: 'Banco do Brasil' },
  { valor: 'santander', rotulo: 'Santander' },
  { valor: 'caixa', rotulo: 'Caixa' },
  { valor: 'outro', rotulo: 'Outro' },
] as const;

const AMBIENTE = [
  { valor: 'producao', rotulo: 'Produção' },
  { valor: 'sandbox', rotulo: 'Sandbox (testes)' },
] as const;

export const CATALOGO_INTEGRACOES = [
  {
    id: 'traccar',
    nome: 'Traccar',
    categoria: 'Rastreamento',
    descricao: 'Telemetria, bateria e bloqueio remoto das motos.',
    funcional: true,
    testavel: true,
    campos: [
      { chave: 'baseUrl', rotulo: 'Endereço do servidor', tipo: 'url', obrigatorio: true, dica: 'Ex.: https://rastreio.suaempresa.com.br' },
      { chave: 'token', rotulo: 'Token de usuário', tipo: 'segredo', dica: 'Recomendado. Ou preencha usuário e senha abaixo.' },
      { chave: 'usuario', rotulo: 'Usuário', tipo: 'texto' },
      { chave: 'senha', rotulo: 'Senha', tipo: 'segredo' },
    ],
  },
  {
    id: 'cielo',
    nome: 'Maquininha Cielo Smart',
    categoria: 'Pagamentos',
    descricao: 'Cobrança do balcão enviada direto para a maquininha: o cliente paga e a baixa sai sozinha.',
    funcional: true,
    testavel: true,
    campos: [
      { chave: 'clientId', rotulo: 'Client-ID', tipo: 'texto', obrigatorio: true, dica: 'Portal de Desenvolvedores Cielo → Minhas credenciais.' },
      { chave: 'accessToken', rotulo: 'Access token', tipo: 'segredo', obrigatorio: true },
      { chave: 'merchantId', rotulo: 'Merchant ID', tipo: 'texto', obrigatorio: true, dica: 'Em produção, pedido à Cielo (integracaosmart@cielo.com.br) com o número do estabelecimento (EC).' },
      { chave: 'ambiente', rotulo: 'Ambiente', tipo: 'selecao', opcoes: AMBIENTE, padrao: 'producao' },
      {
        chave: 'terminais',
        rotulo: 'Maquininhas',
        tipo: 'texto',
        dica: 'Nome e número lógico de cada uma: Balcão=1234567-8; Loja 2=7654321-0. Em branco, o pedido aparece em todas as maquininhas do estabelecimento.',
      },
      {
        chave: 'parcelamento',
        rotulo: 'Parcelado no crédito',
        tipo: 'selecao',
        opcoes: [
          { valor: 'loja', rotulo: 'Sem juros para o cliente (loja)' },
          { valor: 'adm', rotulo: 'Com juros para o cliente (administradora)' },
        ],
        padrao: 'loja',
      },
    ],
  },
  {
    id: 'cielo_link',
    nome: 'Cielo — Link de Pagamento',
    categoria: 'Pagamentos',
    descricao: 'Cartão de crédito e débito no app do cliente, na tela segura da Cielo. A baixa sai sozinha quando a Cielo aprova.',
    funcional: true,
    testavel: true,
    campos: [
      { chave: 'clientId', rotulo: 'ClientId', tipo: 'texto', obrigatorio: true, dica: 'Site Cielo → Configurações → Dados cadastrais → Credenciais da API do Link de Pagamento.' },
      { chave: 'clientSecret', rotulo: 'ClientSecret', tipo: 'segredo', obrigatorio: true },
      { chave: 'parcelasMax', rotulo: 'Parcelas no crédito (máximo)', tipo: 'numero', padrao: '1', dica: 'De 1 a 12. Débito é sempre à vista.' },
      {
        chave: 'meios',
        rotulo: 'Cartões aceitos no app',
        tipo: 'selecao',
        opcoes: [
          { valor: 'credito_debito', rotulo: 'Crédito e débito' },
          { valor: 'credito', rotulo: 'Só crédito' },
          { valor: 'debito', rotulo: 'Só débito' },
        ],
        padrao: 'credito_debito',
      },
    ],
  },
  {
    id: 'pagarme',
    nome: 'Pagar.me',
    categoria: 'Pagamentos',
    descricao: 'PIX e cartão online no app, com baixa automática pelo webhook.',
    funcional: true,
    testavel: true,
    oculto: true,
    campos: [
      { chave: 'secretKey', rotulo: 'Chave secreta (sk_...)', tipo: 'segredo', obrigatorio: true },
      { chave: 'publicKey', rotulo: 'Chave pública (pk_...)', tipo: 'texto', dica: 'Usada para tokenizar cartão no app.' },
      { chave: 'webhookUsuario', rotulo: 'Usuário do webhook', tipo: 'texto', dica: 'Basic Auth configurado na URL do webhook na Pagar.me.' },
      { chave: 'webhookSenha', rotulo: 'Senha do webhook', tipo: 'segredo' },
    ],
  },
  {
    id: 'stone',
    nome: 'Stone',
    categoria: 'Pagamentos',
    descricao: 'Conta e maquininha Stone: cobranças e conciliação.',
    funcional: false,
    testavel: false,
    campos: [
      { chave: 'clientId', rotulo: 'Client ID', tipo: 'texto', obrigatorio: true },
      { chave: 'clientSecret', rotulo: 'Client secret', tipo: 'segredo', obrigatorio: true },
      { chave: 'contaId', rotulo: 'ID da conta Stone', tipo: 'texto' },
      { chave: 'ambiente', rotulo: 'Ambiente', tipo: 'selecao', opcoes: AMBIENTE, padrao: 'producao' },
    ],
  },
  {
    id: 'banco',
    nome: 'Banco (PIX)',
    categoria: 'Bancos',
    descricao: 'PIX direto no banco da empresa.',
    funcional: false,
    testavel: false,
    campos: [
      { chave: 'banco', rotulo: 'Banco', tipo: 'selecao', obrigatorio: true, opcoes: BANCOS },
      { chave: 'agencia', rotulo: 'Agência', tipo: 'texto' },
      { chave: 'conta', rotulo: 'Conta com dígito', tipo: 'texto' },
      { chave: 'chavePix', rotulo: 'Chave PIX de recebimento', tipo: 'texto' },
      { chave: 'clientId', rotulo: 'Client ID da API', tipo: 'texto', obrigatorio: true },
      { chave: 'clientSecret', rotulo: 'Client secret da API', tipo: 'segredo', obrigatorio: true },
      { chave: 'ambiente', rotulo: 'Ambiente', tipo: 'selecao', opcoes: AMBIENTE, padrao: 'producao' },
    ],
  },
  {
    id: 'omie',
    nome: 'Omie',
    categoria: 'ERP',
    descricao: 'ERP: clientes, contas a receber e notas fiscais.',
    funcional: false,
    testavel: true,
    campos: [
      { chave: 'appKey', rotulo: 'App Key', tipo: 'texto', obrigatorio: true, dica: 'Omie → Meus aplicativos → chaves de acesso.' },
      { chave: 'appSecret', rotulo: 'App Secret', tipo: 'segredo', obrigatorio: true },
    ],
  },
  {
    id: 'genesis',
    nome: 'ERP Genesis',
    categoria: 'ERP',
    descricao: 'ERP Genesis: dados de acesso à API.',
    funcional: false,
    testavel: false,
    campos: [
      { chave: 'baseUrl', rotulo: 'Endereço da API', tipo: 'url', obrigatorio: true },
      { chave: 'usuario', rotulo: 'Usuário ou ID do cliente', tipo: 'texto' },
      { chave: 'token', rotulo: 'Token ou senha', tipo: 'segredo', obrigatorio: true },
      { chave: 'empresa', rotulo: 'Código da empresa no Genesis', tipo: 'texto' },
    ],
  },
  {
    id: 'clicksign',
    nome: 'Clicksign',
    categoria: 'Assinatura',
    descricao: 'Assinatura eletrônica dos contratos de locação.',
    funcional: true,
    testavel: true,
    campos: [
      { chave: 'accessToken', rotulo: 'Access token', tipo: 'segredo', obrigatorio: true },
      { chave: 'webhookSecret', rotulo: 'Segredo HMAC do webhook', tipo: 'segredo' },
      { chave: 'ambiente', rotulo: 'Ambiente', tipo: 'selecao', opcoes: AMBIENTE, padrao: 'producao' },
      {
        chave: 'autenticacao',
        rotulo: 'Como o cliente assina',
        tipo: 'selecao',
        opcoes: [
          { valor: 'navegador', rotulo: 'Dentro do app Mobloc (recomendado)' },
          { valor: 'whatsapp', rotulo: 'WhatsApp' },
          { valor: 'email', rotulo: 'E-mail' },
          { valor: 'sms', rotulo: 'SMS' },
        ],
        padrao: 'navegador',
      },
      { chave: 'prazoDias', rotulo: 'Prazo para assinar (dias)', tipo: 'numero', padrao: '7' },
    ],
  },
  {
    id: 'whatsapp',
    nome: 'WhatsApp',
    categoria: 'Notificações',
    descricao: 'Lembretes de vencimento, bloqueio, link de primeiro acesso e avisos ao locatário.',
    funcional: true,
    testavel: true,
    campos: [
      {
        chave: 'provedor',
        rotulo: 'Provedor',
        tipo: 'selecao',
        opcoes: [
          { valor: 'evolution', rotulo: 'Evolution API (na própria VPS)' },
          { valor: 'generico', rotulo: 'Outro (recebe { to, text } com Bearer)' },
        ],
        padrao: 'evolution',
      },
      { chave: 'apiUrl', rotulo: 'Endereço do servidor', tipo: 'url', obrigatorio: true, padrao: EVOLUTION_URL_PADRAO, dica: 'Evolution instalada pelo deploy: http://whatsapp:8080' },
      { chave: 'instancia', rotulo: 'Nome da instância (Evolution)', tipo: 'texto', padrao: 'mobloc', dica: 'Só letras, números, - e _.' },
      { chave: 'token', rotulo: 'Chave da API', tipo: 'segredo', dica: 'Evolution: em branco usa a EVOLUTION_API_KEY do servidor.' },
    ],
  },
  {
    id: 'email',
    nome: 'E-mail (SMTP)',
    categoria: 'Notificações',
    descricao: 'E-mails de cobrança, recuperação de senha e avisos.',
    funcional: true,
    testavel: true,
    campos: [
      { chave: 'smtpUrl', rotulo: 'Servidor SMTP', tipo: 'segredo', obrigatorio: true, dica: 'Formato smtps://usuario:senha@smtp.provedor.com:465' },
      { chave: 'remetente', rotulo: 'Remetente', tipo: 'texto', obrigatorio: true, dica: 'Ex.: Mobloc <nao-responda@mobtec.com.br>' },
    ],
  },
] as const satisfies readonly ProvedorIntegracao[];

export type ProvedorId = (typeof CATALOGO_INTEGRACOES)[number]['id'];
const IDS = new Set<string>(CATALOGO_INTEGRACOES.map((p) => p.id));
export const isProvedorId = (v: string): v is ProvedorId => IDS.has(v);
export const provedorIntegracao = (id: ProvedorId): ProvedorIntegracao => CATALOGO_INTEGRACOES.find((p) => p.id === id)!;

/**
 * Corpo do PUT /admin/integracoes/:provedor. Campo `segredo` vazio ou ausente mantém o valor já salvo;
 * para apagar um segredo opcional, envie `null`.
 */
export const integracaoSalvarSchema = z.object({
  ativo: z.boolean(),
  valores: z.record(z.string(), z.union([z.string().max(2000), z.null()])),
});
export type IntegracaoSalvarInput = z.infer<typeof integracaoSalvarSchema>;

/** Valida os valores finais (já com os segredos mantidos) de um provedor. Devolve as mensagens por campo. */
export function validarValoresIntegracao(id: ProvedorId, valores: Record<string, string | undefined>): Record<string, string> {
  const p = provedorIntegracao(id);
  const erros: Record<string, string> = {};
  for (const c of p.campos) {
    const v = valores[c.chave]?.trim();
    if (!v) {
      if (c.obrigatorio) erros[c.chave] = `Preencha o campo “${c.rotulo}”`;
      continue;
    }
    if (c.tipo === 'url' && !/^https?:\/\/[^\s]+$/i.test(v)) erros[c.chave] = 'Use um endereço que comece com https://';
    if (c.tipo === 'numero' && !/^\d+$/.test(v)) erros[c.chave] = 'Use só números';
    if (c.tipo === 'selecao' && c.opcoes && !c.opcoes.some((o) => o.valor === v)) erros[c.chave] = 'Escolha uma das opções';
  }
  if (id === 'traccar' && !valores.token?.trim() && !(valores.usuario?.trim() && valores.senha?.trim())) {
    erros.token = 'Informe o token, ou usuário e senha';
  }
  if (id === 'whatsapp') {
    if ((valores.provedor || 'generico') === 'generico' && !valores.token?.trim()) erros.token = 'Informe o token do provedor';
    if (valores.provedor === 'evolution' && valores.instancia?.trim() && !/^[\w-]{1,40}$/.test(valores.instancia.trim())) {
      erros.instancia = 'Use só letras, números, - e _';
    }
  }
  if (id === 'cielo') {
    const erro = validarTerminaisMaquininha(valores.terminais);
    if (erro) erros.terminais = erro;
  }
  if (id === 'email' && valores.smtpUrl?.trim() && !/^smtps?:\/\//i.test(valores.smtpUrl.trim())) {
    erros.smtpUrl = 'Use o formato smtp:// ou smtps://usuario:senha@servidor:porta';
  }
  return erros;
}

/** Visão segura devolvida ao painel. */
export interface IntegracaoVisao {
  provedor: ProvedorId;
  /** `painel` = configurada no painel; `env` = valendo pelo .env do servidor; `nenhuma`. */
  origem: 'painel' | 'env' | 'nenhuma';
  ativo: boolean;
  valores: Record<string, string>;
  segredos: Record<string, { preenchido: boolean; final: string | null }>;
  ultimoTeste: { em: string; ok: boolean; mensagem: string } | null;
  atualizadoEm: string | null;
}

/**
 * Número no formato que a Evolution API espera (só dígitos, com o código do país).
 * Telefones brasileiros cadastrados sem o 55 (DDD + número, 10 ou 11 dígitos) ganham o 55.
 */
export function telefoneWhatsapp(telefone: string): string {
  const d = telefone.replace(/\D/g, '');
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
}
