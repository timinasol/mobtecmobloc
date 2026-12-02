import { describe, expect, it } from 'vitest';
import { CATALOGO_INTEGRACOES, integracaoSalvarSchema, isProvedorId, validarValoresIntegracao } from '../src';

describe('catálogo de integrações', () => {
  it('tem os sistemas pedidos, com ids únicos', () => {
    const ids = CATALOGO_INTEGRACOES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['traccar', 'pagarme', 'stone', 'banco', 'omie', 'genesis', 'clicksign', 'whatsapp', 'email']) expect(isProvedorId(id)).toBe(true);
    expect(isProvedorId('inventado')).toBe(false);
  });

  it('exige os campos obrigatórios', () => {
    expect(validarValoresIntegracao('omie', {})).toEqual({ appKey: 'Preencha o campo “App Key”', appSecret: 'Preencha o campo “App Secret”' });
    expect(validarValoresIntegracao('omie', { appKey: 'k', appSecret: 's' })).toEqual({});
  });

  it('Traccar aceita token ou usuário + senha', () => {
    const base = { baseUrl: 'https://rastreio.exemplo.com' };
    expect(validarValoresIntegracao('traccar', base)).toHaveProperty('token');
    expect(validarValoresIntegracao('traccar', { ...base, token: 't' })).toEqual({});
    expect(validarValoresIntegracao('traccar', { ...base, usuario: 'u', senha: 's' })).toEqual({});
    expect(validarValoresIntegracao('traccar', { baseUrl: 'rastreio.exemplo.com', token: 't' })).toHaveProperty('baseUrl');
  });

  it('valida seleção, número e SMTP', () => {
    expect(validarValoresIntegracao('banco', { banco: 'xyz', clientId: 'a', clientSecret: 'b' })).toHaveProperty('banco');
    expect(validarValoresIntegracao('clicksign', { accessToken: 't', prazoDias: 'sete' })).toHaveProperty('prazoDias');
    expect(validarValoresIntegracao('email', { smtpUrl: 'mail.exemplo.com', remetente: 'x' })).toHaveProperty('smtpUrl');
  });

  it('corpo do PUT aceita null para apagar segredo', () => {
    expect(integracaoSalvarSchema.safeParse({ ativo: true, valores: { token: null, baseUrl: 'https://x' } }).success).toBe(true);
    expect(integracaoSalvarSchema.safeParse({ valores: {} }).success).toBe(false);
  });
});
