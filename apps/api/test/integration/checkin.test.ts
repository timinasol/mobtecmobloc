import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, CHECKLIST_OK, closeTestContext, createTestContext, criarMoto, PNG_B64, POSICOES, resetDb, seedBase, uploadFoto, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  ctx.enviados.length = 0;
  base = await seedBase(ctx);
});

const api = (method: 'GET' | 'POST', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

const PONTO = { lat: -18.918, lng: -48.277 };

/** Locação paga, contrato assinado e vistoria de entrega feita, com a moto parada no ponto. */
async function prontaParaCheckin(opts: { gerarQr?: boolean } = {}) {
  const moto = await criarMoto(ctx, base.tenant.id);
  await ctx.prisma.moto.update({ where: { id: moto.id }, data: { ultimaLat: PONTO.lat, ultimaLng: PONTO.lng } });
  ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 0, ignition: false });
  let qr: string | null = null;
  if (opts.gerarQr !== false) {
    const r = await api('POST', `/motos/${moto.id}/checkin-qr`, base.tokenPara(Role.OPERACAO));
    expect(r.statusCode).toBe(200);
    qr = r.json().texto as string;
  }
  const loc = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
  const locacaoId = loc.json().id as string;
  const fatura = (await api('GET', '/me/pagamentos', base.clienteToken)).json()[0] as { id: string };
  await api('POST', `/pagamentos/${fatura.id}/baixa-manual`, base.tokenPara(Role.FINANCEIRO), { metodo: 'PIX', observacao: 'PIX na loja' });
  const contrato = (await api('GET', '/me/contratos', base.clienteToken)).json()[0] as { id: string };
  await api('POST', `/me/contratos/${contrato.id}/assinar`, base.clienteToken, { leituraCompleta: true, aceite: true, assinaturaBase64: PNG_B64, lat: PONTO.lat, lng: PONTO.lng, dispositivo: 'Teste' });
  const fotos = await Promise.all(POSICOES.map(async (posicao) => ({ posicao, storageKey: await uploadFoto(ctx, base.tokenPara(Role.VISTORIADOR)) })));
  const entrega = await api('POST', '/vistorias', base.tokenPara(Role.VISTORIADOR), { locacaoId, tipo: 'ENTREGA', chassiConferido: moto.chassi, checklistItens: CHECKLIST_OK, fotos, bateriaPercentual: 90, hodometroKm: 12, assinaturaClienteBase64: PNG_B64 });
  expect(entrega.statusCode, entrega.body).toBe(201);
  return { moto, locacaoId, qr: qr!, entrega: entrega.json() as { aguardandoCheckin: boolean; bloqueioCheckin: string | null } };
}

/** O cliente libera pelo app (modo antigo); o padrão agora é a equipe liberar na vistoria. */
async function liberacaoPeloCliente() {
  const t = await ctx.prisma.tenant.findUniqueOrThrow({ where: { id: base.tenant.id } });
  await ctx.prisma.tenant.update({ where: { id: base.tenant.id }, data: { configuracoes: { ...(t.configuracoes as object), liberacaoMoto: 'CLIENTE' } } });
}

describe('check-in pelo QR Code da moto', () => {
  it('vistoria deixa a moto bloqueada; o QR confere tudo, libera e o tempo começa a contar', async () => {
    await liberacaoPeloCliente();
    const { moto, locacaoId, qr, entrega } = await prontaParaCheckin();
    expect(entrega).toMatchObject({ aguardandoCheckin: true, bloqueioCheckin: 'ENVIADO' });
    expect(ctx.tracker.comandosEnviados).toEqual([expect.objectContaining({ block: true })]);
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('AGUARDANDO_CHECKIN');
    expect((await api('GET', '/me/locacao-atual', base.clienteToken)).json()).toMatchObject({ situacao: 'AGUARDANDO_CHECKIN' });

    const sit = (await api('GET', '/me/checkin', base.clienteToken)).json();
    expect(sit).toMatchObject({ pronto: true, locacao: { id: locacaoId, moto: { nome: expect.stringMatching(/^Veículo .*Mobloc$/) } } });
    // O cliente não vê modelo nem chassi: só a cor e a marca da locadora.
    expect(sit.locacao.moto).not.toHaveProperty('modelo');
    expect(sit.itens.map((i: { item: string; ok: boolean }) => `${i.item}:${i.ok}`)).toEqual(['CADASTRO:true', 'RESERVA:true', 'CONTRATO:true', 'PAGAMENTO:true', 'VISTORIA:true']);
    expect(JSON.stringify(sit)).not.toContain('checkinToken');

    const antes = Date.now();
    const r = await api('POST', '/me/checkin', base.clienteToken, { qr, lat: PONTO.lat + 0.0005, lng: PONTO.lng });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ liberacao: 'ENVIADO', locacao: { status: 'ATIVA' } });
    expect(ctx.tracker.comandosEnviados.at(-1)).toEqual(expect.objectContaining({ block: false }));
    const loc = await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } });
    expect(loc.checkinEm!.getTime()).toBeGreaterThanOrEqual(antes - 1000);
    expect(loc.dataInicio.getTime()).toBe(loc.checkinEm!.getTime());
    expect(loc.dataFim.getTime() - loc.dataInicio.getTime()).toBe(7 * 86_400_000);
    const m = await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } });
    expect(m).toMatchObject({ bloqueada: false, status: 'LOCADA' });
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'LOCACAO_CHECKIN', entidadeId: locacaoId } })).toBe(1);
    expect((await api('GET', '/me/locacao-atual', base.clienteToken)).json()).toMatchObject({ situacao: 'ATIVA' });

    // Ler de novo não faz nada.
    expect((await api('POST', '/me/checkin', base.clienteToken, { qr, lat: PONTO.lat, lng: PONTO.lng })).statusCode).toBe(404);
  });

  it('recusa QR de outra moto, QR que não é da Mobloc, longe da moto e sem localização', async () => {
    await liberacaoPeloCliente();
    const { qr } = await prontaParaCheckin();
    const outra = await criarMoto(ctx, base.tenant.id);
    const qrOutra = (await api('POST', `/motos/${outra.id}/checkin-qr`, base.tokenPara(Role.OPERACAO))).json().texto as string;
    const tentar = (body: object) => api('POST', '/me/checkin', base.clienteToken, body);
    expect((await tentar({ qr: qrOutra, ...PONTO })).json().error.code).toBe('QR_DE_OUTRA_MOTO');
    expect((await tentar({ qr: 'https://exemplo.com/promo', ...PONTO })).json().error.code).toBe('QR_INVALIDO');
    const longe = await tentar({ qr, lat: PONTO.lat + 0.05, lng: PONTO.lng });
    expect(longe.json().error).toMatchObject({ code: 'LONGE_DA_MOTO' });
    expect((await tentar({ qr })).json().error.code).toBe('LOCALIZACAO_OBRIGATORIA');
    expect(ctx.tracker.comandosEnviados.filter((c) => !c.block)).toHaveLength(0);
  });

  it('trocar o QR invalida a etiqueta antiga', async () => {
    await liberacaoPeloCliente();
    const { moto, qr } = await prontaParaCheckin();
    const novo = (await api('POST', `/motos/${moto.id}/checkin-qr`, base.tokenPara(Role.OPERACAO))).json().texto as string;
    expect((await api('POST', '/me/checkin', base.clienteToken, { qr, ...PONTO })).json().error.code).toBe('QR_DE_OUTRA_MOTO');
    expect((await api('POST', '/me/checkin', base.clienteToken, { qr: novo, ...PONTO })).statusCode).toBe(200);
  });

  it('não libera sem cadastro aprovado e mantém a moto bloqueada', async () => {
    await liberacaoPeloCliente();
    const { qr } = await prontaParaCheckin();
    await ctx.prisma.clienteProfile.updateMany({ where: { userId: base.cliente.id }, data: { statusKyc: 'EM_ANALISE' } });
    const sit = (await api('GET', '/me/checkin', base.clienteToken)).json();
    expect(sit.pronto).toBe(false);
    const r = await api('POST', '/me/checkin', base.clienteToken, { qr, ...PONTO });
    expect(r.json().error).toMatchObject({ code: 'CHECKIN_PENDENTE' });
    expect(ctx.tracker.comandosEnviados.filter((c) => !c.block)).toHaveLength(0);
  });

  it('se o rastreador não confirma a liberação, a locação não começa', async () => {
    await liberacaoPeloCliente();
    const { qr, locacaoId, moto } = await prontaParaCheckin();
    ctx.tracker.setOffline(moto.imeiRastreador!);
    const r = await api('POST', '/me/checkin', base.clienteToken, { qr, ...PONTO });
    expect(r.statusCode).toBe(502);
    expect(r.json().error.code).toBe('LIBERACAO_FALHOU');
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('AGUARDANDO_CHECKIN');
  });

  it('equipe libera sem QR (etiqueta danificada) e cliente não pode usar essa rota', async () => {
    const { locacaoId } = await prontaParaCheckin();
    expect((await api('POST', `/locacoes/${locacaoId}/checkin-manual`, base.clienteToken)).statusCode).toBe(403);
    const r = await api('POST', `/locacoes/${locacaoId}/checkin-manual`, base.tokenPara(Role.OPERACAO));
    expect(r.statusCode).toBe(200);
    expect(r.json().locacao.status).toBe('ATIVA');
  });

  it('moto sem QR gerado: entrega ativa direto, como antes', async () => {
    const { locacaoId, entrega } = await prontaParaCheckin({ gerarQr: false });
    expect(entrega).toMatchObject({ aguardandoCheckin: false, bloqueioCheckin: null });
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('ATIVA');
    expect(ctx.tracker.comandosEnviados).toHaveLength(0);
  });

  it('check-in desligado nas configurações: entrega ativa direto mesmo com QR', async () => {
    await ctx.prisma.tenant.update({ where: { id: base.tenant.id }, data: { configuracoes: { rastreadorOnlineHoras: 24, bateriaMinima: 20, checkinQrCode: false } } });
    const { locacaoId, entrega } = await prontaParaCheckin();
    expect(entrega.aguardandoCheckin).toBe(false);
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('ATIVA');
  });

  it('cancelar locação aguardando check-in devolve a moto ao estoque', async () => {
    const { locacaoId, moto } = await prontaParaCheckin();
    const r = await api('POST', `/locacoes/${locacaoId}/cancelar`, base.tokenPara(Role.OPERACAO), { motivo: 'Cliente desistiu na retirada' });
    expect(r.statusCode).toBe(200);
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).not.toBe('LOCADA');
  });
});

describe('liberação da moto pela equipe lendo o QR na vistoria (padrão)', () => {
  it('cliente não libera pelo app; o vistoriador lê o QR, a moto é desbloqueada e a equipe é avisada', async () => {
    const { moto, locacaoId, qr } = await prontaParaCheckin();
    const sit = (await api('GET', '/me/checkin', base.clienteToken)).json();
    expect(sit).toMatchObject({ quemLibera: 'EQUIPE', pronto: true });
    const pelo = await api('POST', '/me/checkin', base.clienteToken, { qr, ...PONTO });
    expect(pelo.json().error.code).toBe('LIBERACAO_PELA_EQUIPE');
    expect(ctx.tracker.comandosEnviados.filter((c) => !c.block)).toHaveLength(0);

    const r = await api('POST', `/locacoes/${locacaoId}/liberar-qr`, base.tokenPara(Role.VISTORIADOR), { qr });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ liberacao: 'ENVIADO', locacao: { status: 'ATIVA' } });
    expect(ctx.tracker.comandosEnviados.at(-1)).toEqual(expect.objectContaining({ block: false }));
    expect(await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).toMatchObject({ bloqueada: false, status: 'LOCADA' });
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { acao: 'LOCACAO_CHECKIN', entidadeId: locacaoId } });
    expect(log.depois).toMatchObject({ origem: 'VISTORIA_QR' });

    // Toda movimentação vira alerta no sino: locação aberta, pagamento, contrato assinado e moto liberada.
    const tipos = (await ctx.prisma.alerta.findMany({ where: { tenantId: base.tenant.id } })).map((a) => a.tipo);
    expect(tipos).toEqual(expect.arrayContaining(['LOCACAO_NOVA', 'PAGAMENTO_RECEBIDO', 'CONTRATO_ASSINADO', 'MOTO_LIBERADA']));
    const liberada = await ctx.prisma.alerta.findFirstOrThrow({ where: { tipo: 'MOTO_LIBERADA' } });
    expect(liberada.dados).toMatchObject({ link: `/painel/locacoes/${locacaoId}`, origem: 'VISTORIA_QR' });
  });

  it('só quem tem permissão libera, e só com o QR da moto certa', async () => {
    const { locacaoId, qr } = await prontaParaCheckin();
    expect((await api('POST', `/locacoes/${locacaoId}/liberar-qr`, base.clienteToken, { qr })).statusCode).toBe(403);
    expect((await api('POST', `/locacoes/${locacaoId}/liberar-qr`, base.tokenPara(Role.ATENDIMENTO), { qr })).statusCode).toBe(403);
    const outra = await criarMoto(ctx, base.tenant.id);
    const qrOutra = (await api('POST', `/motos/${outra.id}/checkin-qr`, base.tokenPara(Role.OPERACAO))).json().texto as string;
    expect((await api('POST', `/locacoes/${locacaoId}/liberar-qr`, base.tokenPara(Role.VISTORIADOR), { qr: qrOutra })).json().error.code).toBe('QR_DE_OUTRA_MOTO');
    expect((await api('POST', `/locacoes/${locacaoId}/liberar-qr`, base.tokenPara(Role.VISTORIADOR), { qr: 'https://exemplo.com' })).json().error.code).toBe('QR_INVALIDO');
    expect(ctx.tracker.comandosEnviados.filter((c) => !c.block)).toHaveLength(0);
  });

  it('não libera sem contrato assinado', async () => {
    const { locacaoId, qr } = await prontaParaCheckin();
    await ctx.prisma.contrato.updateMany({ where: { locacaoId }, data: { status: 'PENDENTE' } });
    const r = await api('POST', `/locacoes/${locacaoId}/liberar-qr`, base.tokenPara(Role.VISTORIADOR), { qr });
    expect(r.json().error).toMatchObject({ code: 'CHECKIN_PENDENTE' });
    expect(r.json().error.message).toContain('assinar o contrato');
    expect(ctx.tracker.comandosEnviados.filter((c) => !c.block)).toHaveLength(0);
  });

  it('locação sem vistoria de entrega (contrato por assinar) não é liberada', async () => {
    const moto = await criarMoto(ctx, base.tenant.id);
    const qr = (await api('POST', `/motos/${moto.id}/checkin-qr`, base.tokenPara(Role.OPERACAO))).json().texto as string;
    const loc = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
    const r = await api('POST', `/locacoes/${loc.json().id}/liberar-qr`, base.tokenPara(Role.VISTORIADOR), { qr });
    expect(r.json().error.code).toBe('LOCACAO_NAO_AGUARDA_CHECKIN');
  });
});
