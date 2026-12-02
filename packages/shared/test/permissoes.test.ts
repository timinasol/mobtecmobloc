import { describe, expect, it } from 'vitest';
import {
  CATALOGO_PERMISSOES,
  lerMatrizPermissoes,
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

  it('chaves do catálogo são únicas', () => {
    expect(new Set(CATALOGO_PERMISSOES.map((p) => p.chave)).size).toBe(CATALOGO_PERMISSOES.length);
  });
});
