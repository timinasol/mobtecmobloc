import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role, renderizarTemplate } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';
import { TEMPLATE_CONTRATO_PADRAO, TEMPLATE_CONTRATO_PADRAO_ANTERIOR } from '../../src/modules/contratos/template-padrao';
import { lerBlocos } from '../../src/modules/contratos/pdf';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  base = await seedBase(ctx);
});

const api = (method: 'GET' | 'POST' | 'PATCH', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

async function abrirLocacao() {
  const moto = await criarMoto(ctx, base.tenant.id);
  const r = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
  expect(r.statusCode, r.body).toBe(201);
  return (await api('GET', '/me/contratos', base.clienteToken)).json()[0] as { conteudoRenderizado: string };
}

describe('contrato padrão (minuta EMUI revisada)', () => {
  it('preenche preâmbulo, foro e Anexo I com os dados da locadora configurados', async () => {
    const r = await api('PATCH', '/admin/configuracoes', base.tokenPara(Role.ADMIN), {
      contratoRazaoSocial: 'MOBTEC LTDA', contratoEndereco: 'Praça Manoel Bonito nº 164, Centro, Araguari-MG', contratoCidade: 'Araguari/MG',
      contratoContato: 'WhatsApp (34) 99807-0274', contratoValorReposicaoCentavos: 1_099_900, contratoLimiteRoubo: 'R$ 2.000,00',
    });
    expect(r.statusCode, r.body).toBe(200);
    const c = await abrirLocacao();
    const t = c.conteudoRenderizado;
    expect(t).toContain('# CONTRATO DE LOCAÇÃO DE EQUIPAMENTO DE MOBILIDADE ELÉTRICA');
    expect(t).toContain('**MOBTEC LTDA**, empresa de direito privado, situada na Praça Manoel Bonito nº 164');
    expect(t).toContain('o foro da Comarca de Araguari/MG');
    expect(t).toContain('| Valor de reposição do equipamento | R$');
    expect(t).toContain('10.999,00');
    expect(t).toContain('| Contato de suporte | WhatsApp (34) 99807-0274 |');
    expect(t).toContain('responsabilidade do(a) **LOCATÁRIO(A)** ficará limitada a R$ 2.000,00');
    expect(t).toContain(`| Nome | ${base.cliente.nome} |`);
    expect(t).not.toMatch(/\{\{/);
  });

  it('sem dados configurados usa o nome da empresa e não traz a frase do roubo', async () => {
    const t = (await abrirLocacao()).conteudoRenderizado;
    expect(t).toContain('o foro da comarca da sede da LOCADORA');
    expect(t).not.toContain('ficará limitada');
    expect(t).not.toMatch(/\{\{/);
  });

  it('empresa com o modelo antigo intocado passa para a minuta nova (nova versão, auditada)', async () => {
    await ctx.prisma.contratoTemplate.create({ data: { tenantId: base.tenant.id, tipo: 'CONTRATO', versao: 1, nome: 'Contrato padrão', conteudo: TEMPLATE_CONTRATO_PADRAO_ANTERIOR, ativo: true } });
    const t = (await abrirLocacao()).conteudoRenderizado;
    expect(t).toContain('ANEXO I – ORDEM DE LOCAÇÃO');
    const versoes = await ctx.prisma.contratoTemplate.findMany({ where: { tenantId: base.tenant.id, tipo: 'CONTRATO' }, orderBy: { versao: 'asc' } });
    expect(versoes.map((v) => [v.versao, v.ativo])).toEqual([[1, false], [2, true]]);
  });

  it('modelo editado pela empresa não é trocado', async () => {
    await ctx.prisma.contratoTemplate.create({ data: { tenantId: base.tenant.id, tipo: 'CONTRATO', versao: 3, nome: 'Meu contrato', conteudo: 'Contrato próprio de {{cliente.nome}}.', ativo: true } });
    const t = (await abrirLocacao()).conteudoRenderizado;
    expect(t).toBe(`Contrato próprio de ${base.cliente.nome}.`);
  });
});

describe('marcação do modelo', () => {
  it('variável opcional some quando vazia; obrigatória vazia continua dando erro', () => {
    expect(renderizarTemplate('a{{?x.y}}b', { x: { y: '' } })).toBe('ab');
    expect(() => renderizarTemplate('a{{x.y}}b', { x: { y: '' } })).toThrow();
  });

  it('lê título, cláusula, tabela, quebra de página e parágrafo', () => {
    const b = lerBlocos('# T\n\n## C1\n\nTexto **forte**.\n\n| a | b |\n| c | d |\n\n---\n\nFim');
    expect(b.map((x) => x.tipo)).toEqual(['titulo', 'secao', 'paragrafo', 'tabela', 'pagina', 'paragrafo']);
    expect(b[3]).toEqual({ tipo: 'tabela', linhas: [['a', 'b'], ['c', 'd']] });
  });

  it('o modelo padrão começa com título e tem o Anexo I em página própria', () => {
    const b = lerBlocos(TEMPLATE_CONTRATO_PADRAO);
    expect(b[0]?.tipo).toBe('titulo');
    const quebra = b.findIndex((x) => x.tipo === 'pagina');
    expect(b[quebra + 1]).toEqual({ tipo: 'titulo', texto: 'ANEXO I – ORDEM DE LOCAÇÃO' });
  });
});
