import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { closeTestContext, createTestContext, multipart, PNG_BUF, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  base = await seedBase(ctx);
});

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const novoCliente = (over: Record<string, unknown> = {}) => ({
  nome: 'Maria da Silva',
  email: 'Maria@Teste.com',
  cpf: '529.982.247-25',
  telefone: '34988887777',
  dataNascimento: '1990-05-10',
  endereco: { cep: '38400000', logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG' },
  consentimentoPresencial: true,
  ...over,
});
const cadastrar = (token: string, payload: object) => ctx.app.inject({ method: 'POST', url: '/api/v1/clientes', headers: auth(token), payload });
const tokenDoLink = (link: string) => new URL(link).searchParams.get('token')!;

describe('POST /api/v1/clientes (cadastro pelo painel)', () => {
  it('cria cliente com KYC pendente, audita, envia o link e o link cria a senha do app', async () => {
    const res = await cadastrar(base.tokenPara(Role.ATENDIMENTO), novoCliente());
    expect(res.statusCode).toBe(201);
    const { id, acessoEnviado, linkAcesso } = res.json();
    expect(acessoEnviado).toBe(true);
    expect(linkAcesso).toContain('/redefinir-senha?token=');

    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id }, include: { clienteProfile: true } });
    expect(user).toMatchObject({ role: 'CLIENTE', email: 'maria@teste.com', cpf: '52998224725', tenantId: base.tenant.id });
    expect(user.clienteProfile).toMatchObject({ statusKyc: 'PENDENTE', cidade: 'Uberlândia' });
    expect(user.clienteProfile!.consentimentoLgpdEm).not.toBeNull();
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'CLIENTE_CADASTRADO_PAINEL', entidadeId: id } })).toBe(1);
    const notif = await ctx.prisma.notificacao.findFirstOrThrow({ where: { userId: id, tipo: 'PRIMEIRO_ACESSO' } });
    expect(notif.corpo).toContain(linkAcesso);

    // O link não serve de sessão…
    expect((await ctx.app.inject({ url: '/api/v1/me', headers: auth(tokenDoLink(linkAcesso)) })).statusCode).toBe(401);
    // …mas define a senha, e o cliente entra no app com ela.
    const def = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/redefinir-senha', payload: { token: tokenDoLink(linkAcesso), senha: 'minha-senha-1' } });
    expect(def.statusCode).toBe(200);
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { tenantSlug: base.tenant.slug, login: '52998224725', senha: 'minha-senha-1' } });
    expect(login.statusCode).toBe(200);
    expect(login.json().user.id).toBe(id);
  });

  it('sem enviar acesso: não notifica, mas devolve o link para a equipe', async () => {
    const res = await cadastrar(base.adminToken, novoCliente({ enviarAcesso: false, endereco: undefined }));
    expect(res.statusCode).toBe(201);
    expect(res.json().acessoEnviado).toBe(false);
    expect(await ctx.prisma.notificacao.count({ where: { userId: res.json().id } })).toBe(0);
  });

  it('exige o consentimento presencial e CPF válido', async () => {
    expect((await cadastrar(base.adminToken, novoCliente({ consentimentoPresencial: false }))).statusCode).toBe(400);
    expect((await cadastrar(base.adminToken, novoCliente({ cpf: '11111111111' }))).statusCode).toBe(400);
  });

  it('e-mail ou CPF repetido → 409 CLIENTE_DUPLICADO', async () => {
    expect((await cadastrar(base.adminToken, novoCliente())).statusCode).toBe(201);
    const dup = await cadastrar(base.adminToken, novoCliente({ email: 'outro@teste.com' }));
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('CLIENTE_DUPLICADO');
  });

  it('respeita a permissão clientes.cadastrar (financeiro e cliente não podem)', async () => {
    expect((await cadastrar(base.tokenPara(Role.OPERACAO), novoCliente())).statusCode).toBe(201);
    expect((await cadastrar(base.tokenPara(Role.FINANCEIRO), novoCliente({ email: 'f@teste.com', cpf: '11144477735' }))).statusCode).toBe(403);
    expect((await cadastrar(base.clienteToken, novoCliente({ email: 'c@teste.com', cpf: '11144477735' }))).statusCode).toBe(403);
  });
});

describe('POST /api/v1/clientes/:id/enviar-acesso', () => {
  it('mostra o link à equipe só até o cliente criar a senha', async () => {
    const { id, linkAcesso } = (await cadastrar(base.adminToken, novoCliente())).json();
    const reenviar = () => ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${id}/enviar-acesso`, headers: auth(base.adminToken) });
    const antes = await reenviar();
    expect(antes.statusCode).toBe(202);
    expect(antes.json().linkAcesso).toContain('/redefinir-senha?token=');

    await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/redefinir-senha', payload: { token: tokenDoLink(linkAcesso), senha: 'minha-senha-1' } });
    const depois = await reenviar();
    expect(depois.statusCode).toBe(202);
    expect(depois.json().linkAcesso).toBeNull();
  });

  it('cliente cadastrado pelo app: nunca devolve o link', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${base.cliente.id}/enviar-acesso`, headers: auth(base.adminToken) });
    expect(res.statusCode).toBe(202);
    expect(res.json().linkAcesso).toBeNull();
  });
});

describe('POST /api/v1/clientes/:id/documentos', () => {
  const enviar = (id: string, tipo: string, token = base.adminToken) => {
    const mp = multipart(PNG_BUF);
    return ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${id}/documentos?tipo=${tipo}`, headers: { ...auth(token), ...mp.headers }, payload: mp.payload });
  };

  it('guarda criptografado, substitui o anterior e registra a selfie como conferida em pessoa', async () => {
    const { id } = (await cadastrar(base.adminToken, novoCliente())).json();
    expect((await enviar(id, 'CNH')).statusCode).toBe(201);
    expect((await enviar(id, 'CNH')).statusCode).toBe(201);
    expect(await ctx.prisma.documento.count({ where: { userId: id, tipo: 'CNH', deletedAt: null } })).toBe(1);

    const selfie = await enviar(id, 'SELFIE', base.tokenPara(Role.ATENDIMENTO));
    expect(selfie.statusCode).toBe(201);
    const doc = await ctx.prisma.documento.findUniqueOrThrow({ where: { id: selfie.json().id } });
    expect(doc.criptografado).toBe(true);
    expect(doc.provaVida).toMatchObject({ versao: 'presencial-1', conferidoPorId: base.admin.id });
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'DOCUMENTO_ENVIADO_PAINEL' } })).toBe(3);

    // A ficha devolve os documentos enviados.
    const ficha = await ctx.app.inject({ url: `/api/v1/clientes/${id}`, headers: auth(base.adminToken) });
    expect(ficha.json().documentos).toHaveLength(2);
  });

  it('cliente de outra empresa → 404; financeiro → 403', async () => {
    const outra = await seedBase(ctx, 'Outra');
    expect((await enviar(outra.cliente.id, 'CNH')).statusCode).toBe(404);
    expect((await enviar(base.cliente.id, 'CNH', base.tokenPara(Role.FINANCEIRO))).statusCode).toBe(403);
  });
});

describe('verificação de identidade no cadastro pelo painel', () => {
  const enviar = (id: string, tipo: string) => {
    const mp = multipart(PNG_BUF);
    return ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${id}/documentos?tipo=${tipo}`, headers: { ...auth(base.adminToken), ...mp.headers }, payload: mp.payload });
  };
  const kyc = async (id: string) => (await ctx.prisma.clienteProfile.findFirstOrThrow({ where: { userId: id } })).statusKyc;

  it.each(['SELFIE', 'CNH', 'RG_FRENTE'])('%s aprova o KYC de quem foi cadastrado no painel', async (tipo) => {
    const { id } = (await cadastrar(base.adminToken, novoCliente())).json();
    const res = await enviar(id, tipo);
    expect(res.json().kycAprovado).toBe(true);
    expect(await kyc(id)).toBe('APROVADO');
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'KYC_APROVADO', depois: { path: ['origem'], equals: 'CADASTRO_PAINEL' } } })).toBe(1);
  });

  it('comprovante de residência não aprova; cliente na lista restritiva não aprova', async () => {
    const { id } = (await cadastrar(base.adminToken, novoCliente())).json();
    expect((await enviar(id, 'COMPROVANTE_RESIDENCIA')).json().kycAprovado).toBe(false);
    expect(await kyc(id)).toBe('PENDENTE');
    await ctx.prisma.clienteProfile.updateMany({ where: { userId: id }, data: { listaRestritiva: true } });
    expect((await enviar(id, 'CNH')).json().kycAprovado).toBe(false);
    expect(await kyc(id)).toBe('PENDENTE');
  });

  it('cliente cadastrado pelo app continua na análise normal', async () => {
    await ctx.prisma.clienteProfile.updateMany({ where: { userId: base.cliente.id }, data: { statusKyc: 'EM_ANALISE' } });
    expect((await enviar(base.cliente.id, 'CNH')).json().kycAprovado).toBe(false);
    expect(await kyc(base.cliente.id)).toBe('EM_ANALISE');
  });
});
