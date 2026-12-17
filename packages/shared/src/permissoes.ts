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

export const CATALOGO_PERMISSOES = [
  // Painel
  { chave: 'dashboard.ver', grupo: 'Painel', rotulo: 'Ver o dashboard', padrao: TODOS },
  { chave: 'alertas.ver', grupo: 'Painel', rotulo: 'Ver e resolver alertas', padrao: TODOS },
  // Frota
  { chave: 'motos.ver', grupo: 'Frota', rotulo: 'Ver motos', padrao: TODOS },
  { chave: 'motos.gerenciar', grupo: 'Frota', rotulo: 'Cadastrar, editar e mudar status das motos', padrao: [O] },
  { chave: 'motos.bloquear', grupo: 'Frota', rotulo: 'Bloquear e desbloquear motos', padrao: [O, F] },
  { chave: 'rastreamento.ver', grupo: 'Frota', rotulo: 'Ver rastreamento, rotas e comandos', padrao: TODOS },
  { chave: 'geofences.ver', grupo: 'Frota', rotulo: 'Ver cercas virtuais', padrao: TODOS },
  { chave: 'geofences.gerenciar', grupo: 'Frota', rotulo: 'Criar e editar cercas virtuais', padrao: [O] },
  { chave: 'pontos.ver', grupo: 'Frota', rotulo: 'Ver pontos e pátios', padrao: TODOS },
  { chave: 'pontos.gerenciar', grupo: 'Frota', rotulo: 'Criar e editar pontos e pátios', padrao: [O] },
  { chave: 'manutencoes.ver', grupo: 'Frota', rotulo: 'Ver manutenções', padrao: [O, F] },
  { chave: 'manutencoes.gerenciar', grupo: 'Frota', rotulo: 'Abrir e concluir manutenções', padrao: [O] },
  { chave: 'sinistros.ver', grupo: 'Frota', rotulo: 'Ver sinistros', padrao: [O, A, F] },
  { chave: 'sinistros.gerenciar', grupo: 'Frota', rotulo: 'Registrar e atualizar sinistros', padrao: [O, A] },
  // Locação
  { chave: 'reservas.ver', grupo: 'Locação', rotulo: 'Ver reservas', padrao: TODOS },
  { chave: 'reservas.operar', grupo: 'Locação', rotulo: 'Criar, confirmar e cancelar reservas', padrao: [O, A] },
  { chave: 'locacoes.ver', grupo: 'Locação', rotulo: 'Ver locações', padrao: TODOS },
  { chave: 'locacoes.operar', grupo: 'Locação', rotulo: 'Abrir, renovar e encerrar locações', padrao: [O, A] },
  { chave: 'locacoes.trocar_moto', grupo: 'Locação', rotulo: 'Trocar a moto de uma locação', padrao: [O] },
  { chave: 'vistorias.ver', grupo: 'Locação', rotulo: 'Ver vistorias', padrao: [O, V, A, F] },
  { chave: 'vistorias.realizar', grupo: 'Locação', rotulo: 'Fazer vistorias de entrega e devolução', padrao: [O, V] },
  { chave: 'contratos.ver', grupo: 'Locação', rotulo: 'Ver contratos', padrao: TODOS },
  { chave: 'contratos.operar', grupo: 'Locação', rotulo: 'Gerar e reenviar contratos', padrao: [O, A] },
  { chave: 'contratos.templates', grupo: 'Locação', rotulo: 'Editar modelos de contrato', padrao: [] },
  // Clientes
  { chave: 'clientes.ver', grupo: 'Clientes', rotulo: 'Ver clientes e documentos', padrao: [A, F, O] },
  { chave: 'clientes.cadastrar', grupo: 'Clientes', rotulo: 'Cadastrar clientes e enviar documentos pelo painel', padrao: [A, O] },
  { chave: 'clientes.analisar', grupo: 'Clientes', rotulo: 'Aprovar ou reprovar cadastro (KYC)', padrao: [A] },
  { chave: 'clientes.lista_restritiva', grupo: 'Clientes', rotulo: 'Incluir ou remover da lista restritiva', padrao: [] },
  { chave: 'suporte.atender', grupo: 'Clientes', rotulo: 'Atender chamados e chat', padrao: [A, O] },
  // Financeiro
  { chave: 'pagamentos.ver', grupo: 'Financeiro', rotulo: 'Ver pagamentos', padrao: TODOS },
  { chave: 'pagamentos.gerenciar', grupo: 'Financeiro', rotulo: 'Dar baixa, estornar e lançar cobranças', padrao: [F] },
  { chave: 'pagamentos.cobrar', grupo: 'Financeiro', rotulo: 'Gerar PIX ou cobrança de cartão online', padrao: [F, A] },
  { chave: 'planos.gerenciar', grupo: 'Financeiro', rotulo: 'Criar e editar planos e preços', padrao: [F] },
  { chave: 'relatorios.ver', grupo: 'Financeiro', rotulo: 'Ver e exportar relatórios', padrao: [F, O] },
  // Administração
  { chave: 'configuracoes.ver', grupo: 'Administração', rotulo: 'Ver configurações da empresa', padrao: [F, O] },
  { chave: 'configuracoes.editar', grupo: 'Administração', rotulo: 'Alterar configurações e parâmetros', padrao: [] },
  { chave: 'auditoria.ver', grupo: 'Administração', rotulo: 'Ver a trilha de auditoria', padrao: [] },
  { chave: 'usuarios.gerenciar', grupo: 'Administração', rotulo: 'Criar e editar usuários da equipe', padrao: [] },
] as const satisfies ReadonlyArray<{ chave: string; grupo: string; rotulo: string; padrao: readonly PerfilConfiguravel[] }>;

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

/** Lê a matriz salva ignorando perfis e permissões desconhecidos (ex.: permissão removida numa versão nova). */
export function lerMatrizPermissoes(valor: unknown): MatrizPermissoes {
  const r = matrizPermissoesSchema.safeParse(valor ?? {});
  if (!r.success) return {};
  const out: MatrizPermissoes = {};
  for (const perfil of PERFIS_CONFIGURAVEIS) {
    const lista = r.data[perfil];
    if (lista) out[perfil] = [...new Set(lista.filter(isPermissao))];
  }
  return out;
}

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
