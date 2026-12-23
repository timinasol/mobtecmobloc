import { z } from 'zod';
import { Role } from './enums';

/**
 * Permissões editáveis por perfil (por empresa/tenant).
 *
 * - ADMIN e SUPER_ADMIN têm tudo e não são editáveis (evita a empresa se trancar para fora).
 * - CLIENTE usa só o app e não entra na matriz.
 * - Os padrões reproduzem exatamente o acesso que a API dava antes de as permissões existirem.
 * - Só o ADMIN edita a matriz (não é uma permissão delegável: evita autopromoção).
 */
export const PERFIS_CONFIGURAVEIS = [Role.FINANCEIRO, Role.OPERACAO, Role.ATENDIMENTO, Role.VISTORIADOR] as const;
export type PerfilConfiguravel = (typeof PERFIS_CONFIGURAVEIS)[number];

const F = Role.FINANCEIRO;
const O = Role.OPERACAO;
const A = Role.ATENDIMENTO;
const V = Role.VISTORIADOR;
const TODOS = [F, O, A, V] as const;

/**
 * Catálogo organizado por TELA do painel: em cada tela, primeiro a permissão de abrir a tela (`tipo: 'tela'`,
 * que mostra o item no menu) e depois as ações dentro dela (`tipo: 'acao'`, que mostram os botões).
 *
 * `herda`: permissões criadas depois que a empresa já tinha salvo a matriz começam valendo para quem tinha
 * a permissão de onde vieram (ex.: "Receber no balcão" saiu de "Lançar cobranças") — ninguém perde acesso
 * com a atualização. Depois que o ADMIN salva a matriz, vale exatamente o que estiver marcado.
 */
export const CATALOGO_PERMISSOES = [
  // Dashboard
  { chave: 'dashboard.ver', grupo: 'Dashboard', tipo: 'tela', rotulo: 'Abrir o dashboard', padrao: TODOS },
  // Rastreamento
  { chave: 'rastreamento.ver', grupo: 'Rastreamento', tipo: 'tela', rotulo: 'Abrir o mapa, rotas e log de comandos', padrao: TODOS },
  // Devoluções
  { chave: 'devolucoes.ver', grupo: 'Devoluções', tipo: 'tela', rotulo: 'Abrir o acompanhamento de devoluções', padrao: TODOS, herda: 'rastreamento.ver' },
  // Frota
  { chave: 'motos.ver', grupo: 'Frota', tipo: 'tela', rotulo: 'Abrir a frota e a ficha das motos', padrao: TODOS },
  { chave: 'motos.gerenciar', grupo: 'Frota', tipo: 'acao', rotulo: 'Cadastrar, editar, mudar status e gerar QR Code', padrao: [O] },
  { chave: 'motos.bloquear', grupo: 'Frota', tipo: 'acao', rotulo: 'Bloquear e desbloquear motos (e liberar check-in)', padrao: [O, F] },
  // Locações
  { chave: 'locacoes.ver', grupo: 'Locações', tipo: 'tela', rotulo: 'Abrir as locações e o detalhe', padrao: TODOS },
  { chave: 'locacoes.operar', grupo: 'Locações', tipo: 'acao', rotulo: 'Abrir locação', padrao: [O, A] },
  { chave: 'locacoes.renovar', grupo: 'Locações', tipo: 'acao', rotulo: 'Renovar locação', padrao: [O, A], herda: 'locacoes.operar' },
  { chave: 'locacoes.cancelar', grupo: 'Locações', tipo: 'acao', rotulo: 'Cancelar locação não iniciada', padrao: [O, A], herda: 'locacoes.operar' },
  { chave: 'locacoes.trocar_moto', grupo: 'Locações', tipo: 'acao', rotulo: 'Trocar a moto de uma locação', padrao: [O] },
  { chave: 'locacoes.editar', grupo: 'Locações', tipo: 'acao', rotulo: 'Editar datas, valores e observações da locação', padrao: [O], herda: 'locacoes.trocar_moto' },
  { chave: 'locacoes.excluir', grupo: 'Locações', tipo: 'acao', rotulo: 'Excluir locação (cancelada, encerrada ou não iniciada)', padrao: [] },
  { chave: 'contratos.ver', grupo: 'Locações', tipo: 'acao', rotulo: 'Ver e baixar contratos', padrao: TODOS },
  { chave: 'contratos.operar', grupo: 'Locações', tipo: 'acao', rotulo: 'Gerar e reenviar contratos', padrao: [O, A] },
  // Reservas
  { chave: 'reservas.ver', grupo: 'Reservas', tipo: 'tela', rotulo: 'Abrir as reservas', padrao: TODOS },
  { chave: 'reservas.operar', grupo: 'Reservas', tipo: 'acao', rotulo: 'Criar, confirmar, cancelar e converter reservas', padrao: [O, A] },
  { chave: 'reservas.excluir', grupo: 'Reservas', tipo: 'acao', rotulo: 'Excluir reservas (uma ou várias de uma vez)', padrao: [] },
  // Clientes
  { chave: 'clientes.ver', grupo: 'Clientes', tipo: 'tela', rotulo: 'Abrir clientes, ficha e documentos', padrao: [A, F, O] },
  { chave: 'clientes.cadastrar', grupo: 'Clientes', tipo: 'acao', rotulo: 'Cadastrar clientes e enviar documentos', padrao: [A, O] },
  { chave: 'clientes.trocar_senha', grupo: 'Clientes', tipo: 'acao', rotulo: 'Definir uma nova senha para o cliente', padrao: [A, O], herda: 'clientes.cadastrar' },
  { chave: 'clientes.convenio', grupo: 'Clientes', tipo: 'acao', rotulo: 'Liberar planos de convênio (hóspedes do hotel) e gerar códigos', padrao: [A, O], herda: 'clientes.cadastrar' },
  { chave: 'clientes.excluir', grupo: 'Clientes', tipo: 'acao', rotulo: 'Excluir cliente (apaga os dados pessoais; o financeiro fica)', padrao: [A] },
  { chave: 'clientes.analisar', grupo: 'Clientes', tipo: 'acao', rotulo: 'Aprovar ou reprovar cadastro (KYC)', padrao: [A] },
  { chave: 'clientes.lista_restritiva', grupo: 'Clientes', tipo: 'acao', rotulo: 'Incluir ou remover da lista restritiva', padrao: [] },
  // Vistorias
  { chave: 'vistorias.ver', grupo: 'Vistorias', tipo: 'tela', rotulo: 'Abrir as vistorias feitas', padrao: [O, V, A, F] },
  { chave: 'vistorias.realizar', grupo: 'Vistorias', tipo: 'acao', rotulo: 'Fazer vistorias de entrega e devolução', padrao: [O, V] },
  { chave: 'vistorias.excluir', grupo: 'Vistorias', tipo: 'acao', rotulo: 'Excluir vistorias de locações já encerradas ou canceladas', padrao: [] },
  { chave: 'vistorias.liberar_moto', grupo: 'Vistorias', tipo: 'acao', rotulo: 'Liberar a moto lendo o QR Code dela (desbloqueio na entrega)', padrao: [O, V], herda: 'vistorias.realizar' },
  // Financeiro
  { chave: 'pagamentos.ver', grupo: 'Financeiro', tipo: 'tela', rotulo: 'Abrir o financeiro e as faturas', padrao: TODOS },
  { chave: 'pagamentos.receber', grupo: 'Financeiro', tipo: 'acao', rotulo: 'Receber no balcão (dinheiro, PIX, cartão)', padrao: [F], herda: 'pagamentos.gerenciar' },
  { chave: 'pagamentos.cobrar', grupo: 'Financeiro', tipo: 'acao', rotulo: 'Enviar PIX ou cobrar cartão online', padrao: [F, A] },
  { chave: 'pagamentos.gerenciar', grupo: 'Financeiro', tipo: 'acao', rotulo: 'Lançar cobranças avulsas (multa, avaria)', padrao: [F] },
  { chave: 'pagamentos.estornar', grupo: 'Financeiro', tipo: 'acao', rotulo: 'Estornar ou cancelar faturas', padrao: [F], herda: 'pagamentos.gerenciar' },
  { chave: 'pagamentos.exportar', grupo: 'Financeiro', tipo: 'acao', rotulo: 'Exportar recebíveis e conciliar', padrao: [F], herda: 'pagamentos.gerenciar' },
  // Alertas
  { chave: 'alertas.ver', grupo: 'Alertas', tipo: 'tela', rotulo: 'Abrir a central de alertas', padrao: TODOS },
  { chave: 'alertas.resolver', grupo: 'Alertas', tipo: 'acao', rotulo: 'Marcar alertas como resolvidos', padrao: TODOS, herda: 'alertas.ver' },
  // Cercas virtuais
  { chave: 'geofences.ver', grupo: 'Cercas virtuais', tipo: 'tela', rotulo: 'Abrir as cercas virtuais', padrao: TODOS },
  { chave: 'geofences.gerenciar', grupo: 'Cercas virtuais', tipo: 'acao', rotulo: 'Criar e editar cercas virtuais', padrao: [O] },
  // Atendimento
  { chave: 'suporte.atender', grupo: 'Atendimento', tipo: 'tela', rotulo: 'Abrir e atender chamados e chat', padrao: [A, O] },
  // Manutenção
  { chave: 'manutencoes.ver', grupo: 'Manutenção', tipo: 'tela', rotulo: 'Abrir as manutenções', padrao: [O, F] },
  { chave: 'manutencoes.gerenciar', grupo: 'Manutenção', tipo: 'acao', rotulo: 'Abrir e concluir manutenções', padrao: [O] },
  // Sinistros
  { chave: 'sinistros.ver', grupo: 'Sinistros', tipo: 'tela', rotulo: 'Abrir os sinistros', padrao: [O, A, F] },
  { chave: 'sinistros.gerenciar', grupo: 'Sinistros', tipo: 'acao', rotulo: 'Registrar e atualizar sinistros', padrao: [O, A] },
  // Planos
  { chave: 'planos.gerenciar', grupo: 'Planos', tipo: 'tela', rotulo: 'Abrir, criar e editar planos e preços', padrao: [F] },
  // Pontos / pátios
  { chave: 'pontos.ver', grupo: 'Pontos / pátios', tipo: 'tela', rotulo: 'Abrir os pontos e pátios', padrao: TODOS },
  { chave: 'pontos.gerenciar', grupo: 'Pontos / pátios', tipo: 'acao', rotulo: 'Criar e editar pontos e pátios', padrao: [O] },
  // Relatórios
  { chave: 'relatorios.ver', grupo: 'Relatórios', tipo: 'tela', rotulo: 'Abrir e exportar relatórios', padrao: [F, O] },
  // Configurações
  { chave: 'configuracoes.ver', grupo: 'Configurações', tipo: 'tela', rotulo: 'Ver os parâmetros da empresa', padrao: [F, O] },
  { chave: 'configuracoes.editar', grupo: 'Configurações', tipo: 'acao', rotulo: 'Alterar parâmetros', padrao: [] },
  { chave: 'usuarios.gerenciar', grupo: 'Configurações', tipo: 'acao', rotulo: 'Criar e editar usuários da equipe', padrao: [] },
  { chave: 'auditoria.ver', grupo: 'Configurações', tipo: 'acao', rotulo: 'Ver auditoria e atividade da equipe', padrao: [] },
  { chave: 'contratos.templates', grupo: 'Configurações', tipo: 'acao', rotulo: 'Editar modelos de contrato', padrao: [] },
] as const satisfies ReadonlyArray<{ chave: string; grupo: string; tipo: 'tela' | 'acao'; rotulo: string; padrao: readonly PerfilConfiguravel[]; herda?: string }>;

export type Permissao = (typeof CATALOGO_PERMISSOES)[number]['chave'];
export const TODAS_PERMISSOES: Permissao[] = CATALOGO_PERMISSOES.map((p) => p.chave);

const CHAVES = new Set<string>(TODAS_PERMISSOES);
export const isPermissao = (v: string): v is Permissao => CHAVES.has(v);

export const PERMISSOES_PADRAO: Record<PerfilConfiguravel, Permissao[]> = Object.fromEntries(
  PERFIS_CONFIGURAVEIS.map((perfil) => [
    perfil,
    CATALOGO_PERMISSOES.filter((p) => (p.padrao as readonly Role[]).includes(perfil)).map((p) => p.chave),
  ]),
) as Record<PerfilConfiguravel, Permissao[]>;

const isConfiguravel = (r: Role): r is PerfilConfiguravel => (PERFIS_CONFIGURAVEIS as readonly Role[]).includes(r);

/** Matriz salva por tenant (coluna `Tenant.permissoes`): só os perfis alterados aparecem. */
export const matrizPermissoesSchema = z
  .object(
    Object.fromEntries(PERFIS_CONFIGURAVEIS.map((p) => [p, z.array(z.string()).optional()])) as Record<
      PerfilConfiguravel,
      z.ZodOptional<z.ZodArray<z.ZodString>>
    >,
  )
  .partial();
export type MatrizPermissoes = Partial<Record<PerfilConfiguravel, Permissao[]>>;

/** Permissões que existiam antes de a matriz passar a registrar o catálogo conhecido (`_conhecidas`). */
const LEGADO = new Set<string>([
  'dashboard.ver', 'alertas.ver', 'motos.ver', 'motos.gerenciar', 'motos.bloquear', 'rastreamento.ver', 'geofences.ver', 'geofences.gerenciar',
  'pontos.ver', 'pontos.gerenciar', 'manutencoes.ver', 'manutencoes.gerenciar', 'sinistros.ver', 'sinistros.gerenciar', 'reservas.ver',
  'reservas.operar', 'locacoes.ver', 'locacoes.operar', 'locacoes.trocar_moto', 'vistorias.ver', 'vistorias.realizar', 'contratos.ver',
  'contratos.operar', 'contratos.templates', 'clientes.ver', 'clientes.cadastrar', 'clientes.analisar', 'clientes.lista_restritiva',
  'suporte.atender', 'pagamentos.ver', 'pagamentos.gerenciar', 'pagamentos.cobrar', 'planos.gerenciar', 'relatorios.ver',
  'configuracoes.ver', 'configuracoes.editar', 'auditoria.ver', 'usuarios.gerenciar',
]);

/**
 * Lê a matriz salva ignorando perfis e permissões desconhecidos (ex.: permissão removida numa versão nova).
 * Permissão criada depois do último salvamento (fora de `_conhecidas`) vale para quem tem a de onde ela veio (`herda`).
 */
export function lerMatrizPermissoes(valor: unknown): MatrizPermissoes {
  const r = matrizPermissoesSchema.safeParse(valor ?? {});
  if (!r.success) return {};
  const salvas = (valor as { _conhecidas?: unknown } | null)?._conhecidas;
  const conhecidas = Array.isArray(salvas) ? new Set(salvas.filter((x): x is string => typeof x === 'string')) : LEGADO;
  const novas = CATALOGO_PERMISSOES.filter((p) => 'herda' in p && !conhecidas.has(p.chave)) as Array<{ chave: Permissao; herda: Permissao }>;
  const out: MatrizPermissoes = {};
  for (const perfil of PERFIS_CONFIGURAVEIS) {
    const lista = r.data[perfil];
    if (!lista) continue;
    const set = new Set(lista.filter(isPermissao));
    for (const p of novas) if (set.has(p.herda)) set.add(p.chave);
    out[perfil] = [...set];
  }
  return out;
}

/** Valor a gravar em `Tenant.permissoes`: a matriz e o catálogo conhecido neste momento. */
export function gravarMatrizPermissoes(m: MatrizPermissoes) {
  return { ...m, _conhecidas: [...TODAS_PERMISSOES] };
}

/** Permissões da tela (para a matriz agrupada e o menu). */
export const TELAS_PERMISSOES = [...new Set(CATALOGO_PERMISSOES.map((p) => p.grupo))];

/** Permissões efetivas de um perfil na empresa. */
export function permissoesDoPerfil(role: Role, matriz: MatrizPermissoes = {}): Permissao[] {
  if (role === Role.SUPER_ADMIN || role === Role.ADMIN) return [...TODAS_PERMISSOES];
  if (!isConfiguravel(role)) return [];
  return matriz[role] ?? PERMISSOES_PADRAO[role];
}

/**
 * Corpo do PUT /admin/permissoes: a lista completa de permissões de cada perfil enviado.
 * `null` volta o perfil ao padrão do sistema.
 */
const listaPermissoes = z.array(z.string().refine(isPermissao, { message: 'Permissão desconhecida' })).nullable().optional();
export const permissoesUpdateSchema = z.object({
  perfis: z
    .object(Object.fromEntries(PERFIS_CONFIGURAVEIS.map((p) => [p, listaPermissoes])) as Record<PerfilConfiguravel, typeof listaPermissoes>)
    .refine((o) => Object.keys(o).length > 0, { message: 'Envie ao menos um perfil' }),
});
export type PermissoesUpdateInput = z.infer<typeof permissoesUpdateSchema>;
