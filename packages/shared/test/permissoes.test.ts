import { describe, expect, it } from 'vitest';
import {
  CATALOGO_PERMISSOES,
  gravarMatrizPermissoes,
  lerMatrizPermissoes,
  TELAS_PERMISSOES,
  PERMISSOES_PADRAO,
  permissoesDoPerfil,
  permissoesUpdateSchema,
  Role,
  TODAS_PERMISSOES,
} from '../src';

describe('permissões por perfil', () => {
  it('ADMIN e SUPER_ADMIN têm tudo, sempre; CLIENTE não tem nada no painel', () => {
    const matriz = { FINANCEIRO: [] };
    expect(permissoesDoPerfil(Role.ADMIN, matriz)).toEqual(TODAS_PERMISSOES);
    expect(permissoesDoPerfil(Role.SUPER_ADMIN)).toEqual(TODAS_PERMISSOES);
    expect(permissoesDoPerfil(Role.CLIENTE)).toEqual([]);
  });

  it('usa o padrão até a empresa salvar outra coisa para o perfil', () => {
    expect(permissoesDoPerfil(Role.OPERACAO)).toEqual(PERMISSOES_PADRAO.OPERACAO);
    expect(permissoesDoPerfil(Role.OPERACAO, { OPERACAO: ['motos.ver'] })).toEqual(['motos.ver']);
    expect(permissoesDoPerfil(Role.OPERACAO, { OPERACAO: [] })).toEqual([]);
  });

  it('padrões reproduzem as regras antigas (amostra)', () => {
    expect(PERMISSOES_PADRAO.OPERACAO).toContain('motos.gerenciar');
    expect(PERMISSOES_PADRAO.FINANCEIRO).toContain('motos.bloquear');
    expect(PERMISSOES_PADRAO.FINANCEIRO).not.toContain('motos.gerenciar');
    expect(PERMISSOES_PADRAO.VISTORIADOR).toContain('vistorias.realizar');
    expect(PERMISSOES_PADRAO.ATENDIMENTO).toContain('clientes.analisar');
    for (const perfil of Object.values(PERMISSOES_PADRAO)) {
      expect(perfil).not.toContain('usuarios.gerenciar');
      expect(perfil).not.toContain('configuracoes.editar');
    }
  });

  it('ignora perfis e permissões desconhecidos ao ler o que está salvo', () => {
    expect(lerMatrizPermissoes({ OPERACAO: ['motos.ver', 'nao.existe', 'motos.ver'], ADMIN: [], lixo: 1 })).toEqual({ OPERACAO: ['motos.ver'] });
    expect(lerMatrizPermissoes('quebrado')).toEqual({});
  });

  it('valida o corpo do PUT', () => {
    expect(permissoesUpdateSchema.safeParse({ perfis: { OPERACAO: ['motos.ver'] } }).success).toBe(true);
    expect(permissoesUpdateSchema.safeParse({ perfis: { OPERACAO: null } }).success).toBe(true);
    expect(permissoesUpdateSchema.safeParse({ perfis: { OPERACAO: ['inventada'] } }).success).toBe(false);
    expect(permissoesUpdateSchema.safeParse({ perfis: {} }).success).toBe(false);
  });

  it('permissão nova herda de onde veio numa matriz salva antes dela, e respeita o que o ADMIN salvou depois', () => {
    // Salvo antes (sem _conhecidas): quem lançava cobranças passa a receber, estornar e exportar; quem operava, renovar/cancelar.
    const antiga = lerMatrizPermissoes({ FINANCEIRO: ['pagamentos.ver', 'pagamentos.gerenciar'], OPERACAO: ['locacoes.ver', 'locacoes.operar', 'rastreamento.ver'] });
    expect(antiga.FINANCEIRO).toEqual(expect.arrayContaining(['pagamentos.receber', 'pagamentos.estornar', 'pagamentos.exportar']));
    expect(antiga.OPERACAO).toEqual(expect.arrayContaining(['locacoes.renovar', 'locacoes.cancelar', 'devolucoes.ver']));
    expect(antiga.OPERACAO).not.toContain('pagamentos.receber');
    // Salvo depois (com _conhecidas): o que foi desmarcado continua desmarcado.
    const nova = lerMatrizPermissoes(gravarMatrizPermissoes({ FINANCEIRO: ['pagamentos.ver', 'pagamentos.gerenciar'] }));
    expect(nova.FINANCEIRO).toEqual(['pagamentos.ver', 'pagamentos.gerenciar']);
  });

  it('toda ação pertence a uma tela que tem a permissão de abrir', () => {
    for (const tela of TELAS_PERMISSOES) expect(CATALOGO_PERMISSOES.some((p) => p.grupo === tela && p.tipo === 'tela'), tela).toBe(true);
  });

  it('chaves do catálogo são únicas', () => {
    expect(new Set(CATALOGO_PERMISSOES.map((p) => p.chave)).size).toBe(CATALOGO_PERMISSOES.length);
  });
});
