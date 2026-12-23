import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import {
  auth,
  CHECKLIST_OK,
  closeTestContext,
  createTestContext,
  criarMoto,
  multipart,
  PNG_B64,
  PNG_BUF,
  POSICOES,
  resetDb,
  seedBase,
  uploadFoto,
  type TestContext,
} from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  ctx.enviados.length = 0;
  base = await seedBase(ctx);
});

const api = (method: 'GET' | 'POST' | 'PATCH', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

describe('jornada completa do locatário', () => {
  it('cadastro → KYC → locação → PIX → assinatura → entrega → renovação → devolução', async () => {
    // 1. Cadastro pelo app
    const cad = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/cadastro',
      payload: {
        tenantSlug: base.tenant.slug,
        nome: 'Maria Souza',
        email: 'maria@teste.com',
        cpf: '529.982.247-25',
        telefone: '34991112222',
        senha: 'senha-forte-1',
        dataNascimento: '1995-04-10',
        endereco: { cep: '38400-100', logradouro: 'Av. João Naves de Ávila', numero: '2121', bairro: 'Santa Mônica', cidade: 'Uberlândia', uf: 'mg' },
        aceiteTermos: true,
      },
    });
    expect(cad.statusCode).toBe(201);
    const tokenCliente = cad.json().token as string;
    const clienteId = cad.json().user.id as string;
    // O app registra o token de push logo após o login.
    const chave = (await api('GET', '/me/push/config', tokenCliente)).json() as { chavePublica: string };
    expect(chave.chavePublica).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect((await api('POST', '/me/push/inscricoes', tokenCliente, { endpoint: 'https://push.teste/maria', keys: { p256dh: 'BMaria-p256dh-chave', auth: 'auth-maria' } })).statusCode).toBe(201);

    // 2. Sem KYC aprovado não aluga
    const moto = await criarMoto(ctx, base.tenant.id);
    const semKyc = await api('POST', '/locacoes', base.adminToken, { clienteId, motoId: moto.id, planoId: base.plano.id });
    expect(semKyc.json().error.code).toBe('KYC_NAO_APROVADO');

    // 3. Documentos (criptografados) + envio para análise
    const semDocs = await api('POST', '/me/kyc/enviar', tokenCliente);
    expect(semDocs.json().error).toMatchObject({ code: 'DOCUMENTOS_PENDENTES' });
    // Selfie sem prova de vida é recusada; com prova de vida (feita no app) é aceita — sem CNH/RG.
    const enviarSelfie = (query: string) => {
      const mp = multipart(PNG_BUF);
      return ctx.app.inject({ method: 'POST', url: `/api/v1/me/documentos?tipo=SELFIE${query}`, headers: { ...auth(tokenCliente), ...mp.headers }, payload: mp.payload });
    };
    expect((await enviarSelfie('')).statusCode).toBe(400);
    const rapida = { versao: 'web-1', desafios: ['PISCAR', 'SORRIR'], quadrosAnalisados: 2, duracaoMs: 300, concluidaEm: new Date().toISOString() };
    expect((await enviarSelfie(`&provaVida=${encodeURIComponent(JSON.stringify(rapida))}`)).statusCode).toBe(400);
    const provaVida = { ...rapida, quadrosAnalisados: 14, duracaoMs: 7200 };
    expect((await enviarSelfie(`&provaVida=${encodeURIComponent(JSON.stringify(provaVida))}`)).statusCode).toBe(201);
    const doc = await ctx.prisma.documento.findFirstOrThrow({ where: { userId: clienteId, tipo: 'SELFIE', deletedAt: null } });
    expect(doc.provaVida).toMatchObject({ versao: 'web-1', desafios: ['PISCAR', 'SORRIR'] });
    expect(ctx.storage.arquivos.get(doc.storageKey)!.body.equals(PNG_BUF)).toBe(false); // criptografado em repouso
    // Com a aprovação automática desligada, o cadastro vai para a análise da equipe.
    expect((await api('PATCH', '/admin/configuracoes', base.adminToken, { kycAutomaticoApp: false })).statusCode).toBe(200);
    expect((await api('POST', '/me/kyc/enviar', tokenCliente)).json()).toEqual({ statusKyc: 'EM_ANALISE' });

    // Atendente baixa o documento descriptografado (acesso auditado)
    const download = await api('GET', `/clientes/${clienteId}/documentos/${doc.id}`, base.tokenPara(Role.ATENDIMENTO));
    expect(download.rawPayload.equals(PNG_BUF)).toBe(true);
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'DOCUMENTO_ACESSADO' } })).toBe(1);

    // 4. Reprovar exige motivo; aprovar notifica
    expect((await api('PATCH', `/clientes/${clienteId}/kyc`, base.adminToken, { decisao: 'REPROVADO' })).statusCode).toBe(400);
    expect((await api('PATCH', `/clientes/${clienteId}/kyc`, base.adminToken, { decisao: 'APROVADO', score: 720 })).statusCode).toBe(200);

    // 5. Abertura gera contrato (PDF com hash)
    const abertura = await api('POST', '/locacoes', base.adminToken, { clienteId, motoId: moto.id, planoId: base.plano.id });
    expect(abertura.statusCode).toBe(201);
    const locacaoId = abertura.json().id as string;
    const contrato = await ctx.prisma.contrato.findFirstOrThrow({ where: { locacaoId } });
    expect(contrato).toMatchObject({ tipo: 'CONTRATO', status: 'PENDENTE' });
    expect(contrato.conteudoRenderizado).toContain(moto.chassi);
    expect(contrato.conteudoRenderizado).toContain('529.982.247-25');
    expect(ctx.storage.arquivos.get(contrato.pdfKey)!.body.subarray(0, 4).toString()).toBe('%PDF');

    // 6. Cliente paga com PIX → QR gerado → webhook charge.paid confirma
    const fatura = (await api('GET', '/me/pagamentos?status=abertos', tokenCliente)).json()[0];
    expect(fatura.valorCentavos).toBe(54900);
    const pix = await api('POST', `/pagamentos/${fatura.id}/cobrar`, tokenCliente, { metodo: 'PIX' });
    expect(pix.statusCode).toBe(200);
    expect(pix.json().pixQrCode).toMatch(/^000201/);
    const chargeId = (await ctx.prisma.pagamento.findUniqueOrThrow({ where: { id: fatura.id } })).gatewayChargeId!;
    const hook = ctx.payment.webhookPagamento(chargeId);
    const wh = await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/pagamentos', headers: { authorization: ctx.payment.authHeader() }, payload: hook });
    expect(wh.json()).toEqual({ resultado: 'CONFIRMADO' });
    const repetido = await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/pagamentos', headers: { authorization: ctx.payment.authHeader() }, payload: hook });
    expect(repetido.json()).toEqual({ resultado: 'DUPLICADO' });
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).statusPagamento).toBe('PAGO');

    // 7. Entrega antes da assinatura é recusada
    const fotos = await Promise.all(POSICOES.map(async (posicao) => ({ posicao, storageKey: await uploadFoto(ctx, base.adminToken) })));
    const vistoriaBase = { locacaoId, chassiConferido: moto.chassi.toLowerCase(), checklistItens: CHECKLIST_OK, fotos, bateriaPercentual: 95, hodometroKm: 100, assinaturaClienteBase64: PNG_B64 };
    expect((await api('POST', '/vistorias', base.tokenPara(Role.VISTORIADOR), { ...vistoriaBase, tipo: 'ENTREGA' })).json().error.code).toBe('LOCACAO_NAO_PRONTA');

    // 8. Assinatura no app com evidências → PDF final imutável
    const sem = await api('POST', `/me/contratos/${contrato.id}/assinar`, tokenCliente, { leituraCompleta: false, aceite: true, assinaturaBase64: PNG_B64 });
    expect(sem.statusCode).toBe(400);
    const ass = await api('POST', `/me/contratos/${contrato.id}/assinar`, tokenCliente, { leituraCompleta: true, aceite: true, assinaturaBase64: PNG_B64, selfieBase64: PNG_B64, lat: -18.91, lng: -48.27, dispositivo: 'iPhone 15' });
    expect(ass.statusCode).toBe(200);
    expect(ass.json()).toMatchObject({ status: 'ASSINADO' });
    const assinatura = await ctx.prisma.assinaturaContrato.findUniqueOrThrow({ where: { contratoId: contrato.id } });
    expect(assinatura).toMatchObject({ hashDocumento: contrato.hashSha256, dispositivo: 'iPhone 15' });
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('PENDENTE_VISTORIA');

    // 9. Vistoria por chassi: chassi divergente e foto faltando são barrados
    const divergente = await api('POST', '/vistorias', base.tokenPara(Role.VISTORIADOR), { ...vistoriaBase, tipo: 'ENTREGA', chassiConferido: '9BWZZZ377VT999999' });
    expect(divergente.json().error.code).toBe('CHASSI_DIVERGENTE');
    const semFotoChassi = await api('POST', '/vistorias', base.tokenPara(Role.VISTORIADOR), { ...vistoriaBase, tipo: 'ENTREGA', fotos: fotos.filter((f) => f.posicao !== 'CHASSI') });
    expect(semFotoChassi.json().error).toMatchObject({ code: 'VISTORIA_INCOMPLETA', details: [{ codigo: 'FOTO_OBRIGATORIA_AUSENTE', detalhe: 'CHASSI' }] });
    const entrega = await api('POST', '/vistorias', base.tokenPara(Role.VISTORIADOR), { ...vistoriaBase, tipo: 'ENTREGA' });
    expect(entrega.statusCode).toBe(201);
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('ATIVA');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('LOCADA');

    // 10. App: minha moto + renovação com aditivo
    const minha = (await api('GET', '/me/locacao-atual', tokenCliente)).json();
    expect(minha.situacao).toBe('ATIVA');
    expect(minha.progresso.totalDias).toBe(7);
    // O cliente vê a moto só pela cor e pela marca da locadora: nada de chassi, modelo ou nome interno.
    expect(minha.chassiMascarado).toBeUndefined();
    expect(minha.locacao.moto).not.toHaveProperty('chassi');
    expect(minha.locacao.moto.nome).toMatch(/^Veículo .*Mobloc$/);
    const renov = await api('POST', `/me/locacoes/${locacaoId}/renovar`, tokenCliente, {});
    expect(renov.statusCode).toBe(201);
    expect(await ctx.prisma.contrato.count({ where: { locacaoId: renov.json().id, tipo: 'ADITIVO' } })).toBe(1);

    // 11. Devolução com avaria acima da caução → cobra a diferença, encerra e manda para manutenção
    const devolucao = await api('POST', '/vistorias', base.tokenPara(Role.VISTORIADOR), {
      ...vistoriaBase,
      tipo: 'DEVOLUCAO',
      hodometroKm: 340,
      checklistItens: CHECKLIST_OK.map((c) => (c.item === 'CARENAGEM' ? { item: 'CARENAGEM', ok: false, observacao: 'Trincada' } : c)),
      avarias: [{ item: 'CARENAGEM', descricao: 'Carenagem lateral trincada', valorCentavos: 45000 }],
    });
    expect(devolucao.statusCode).toBe(201);
    expect(devolucao.json().diferencas).toEqual([expect.objectContaining({ item: 'CARENAGEM' })]);
    expect(devolucao.json().acerto).toMatchObject({ caucaoPaga: 30000, totalAvarias: 45000, aCobrar: 15000, caucaoADevolver: 0 });
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('ENCERRADA');
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: renov.json().id } })).status).toBe('CANCELADA');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('MANUTENCAO');
    expect(await ctx.prisma.pagamento.count({ where: { locacaoId, tipo: 'AVARIA', valorCentavos: 15000 } })).toBe(1);

    const comparacao = (await api('GET', `/vistorias/locacao/${locacaoId}/comparacao`, base.adminToken)).json();
    expect(comparacao.kmRodados).toBe(240);
    // Notificações push foram disparadas ao longo da jornada.
    expect(ctx.enviados.filter((e) => e.canal === 'PUSH').length).toBeGreaterThan(0);
  });
});

describe('KYC automático pelo app', () => {
  const provaVida = { versao: 'web-1', desafios: ['PISCAR', 'SORRIR'], quadrosAnalisados: 14, duracaoMs: 7200, concluidaEm: new Date().toISOString() };
  async function cadastrarComSelfie(cpf: string, email: string) {
    const cad = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/cadastro',
      payload: {
        tenantSlug: base.tenant.slug, nome: 'Ana Lima', email, cpf, telefone: '34991113333', senha: 'senha-forte-1', dataNascimento: '1990-01-01',
        endereco: { cep: '38400-100', logradouro: 'Rua A', numero: '1', bairro: 'Centro', cidade: 'Uberlândia', uf: 'mg' }, aceiteTermos: true,
      },
    });
    expect(cad.statusCode).toBe(201);
    const token = cad.json().token as string;
    const mp = multipart(PNG_BUF);
    const up = await ctx.app.inject({ method: 'POST', url: `/api/v1/me/documentos?tipo=SELFIE&provaVida=${encodeURIComponent(JSON.stringify(provaVida))}`, headers: { ...auth(token), ...mp.headers }, payload: mp.payload });
    expect(up.statusCode).toBe(201);
    return { token, id: cad.json().user.id as string };
  }

  it('cadastro com todas as verificações entra aprovado e fica auditado', async () => {
    const c = await cadastrarComSelfie('529.982.247-25', 'ana@teste.com');
    expect((await api('POST', '/me/kyc/enviar', c.token)).json()).toEqual({ statusKyc: 'APROVADO' });
    expect((await ctx.prisma.clienteProfile.findFirstOrThrow({ where: { userId: c.id } })).statusKyc).toBe('APROVADO');
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { acao: 'KYC_APROVADO' } });
    expect(audit.depois).toMatchObject({ origem: 'APP_AUTOMATICO', verificacoes: { provaVidaNoApp: true, cpfValido: true, consentimentoLgpd: true } });
    // Já pode locar.
    const moto = await criarMoto(ctx, base.tenant.id);
    expect((await api('POST', '/locacoes', base.adminToken, { clienteId: c.id, motoId: moto.id, planoId: base.plano.id })).statusCode).toBe(201);
  });

  it('lista restritiva ou reprovação anterior vão para análise da equipe', async () => {
    const c = await cadastrarComSelfie('111.444.777-35', 'bia@teste.com');
    await ctx.prisma.clienteProfile.updateMany({ where: { userId: c.id }, data: { listaRestritiva: true } });
    expect((await api('POST', '/me/kyc/enviar', c.token)).json()).toEqual({ statusKyc: 'EM_ANALISE' });

    await ctx.prisma.clienteProfile.updateMany({ where: { userId: c.id }, data: { listaRestritiva: false, statusKyc: 'REPROVADO' } });
    expect((await api('POST', '/me/kyc/enviar', c.token)).json()).toEqual({ statusKyc: 'EM_ANALISE' });
  });
});
