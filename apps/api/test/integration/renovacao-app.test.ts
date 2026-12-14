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
  base = await seedBase(ctx);
});

const api = (method: 'GET' | 'POST', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

/** Locação ativa feita pelo caminho real (sem QR: vira ATIVA na vistoria de entrega). */
async function locacaoAtiva() {
  const moto = await criarMoto(ctx, base.tenant.id);
  ctx.tracker.setTelemetry(moto.imeiRastreador!, { speedKmh: 0, ignition: false });
  const locacaoId = (await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id })).json().id as string;
  const fatura = (await api('GET', '/me/pagamentos', base.clienteToken)).json()[0] as { id: string };
  await api('POST', `/pagamentos/${fatura.id}/baixa-manual`, base.tokenPara(Role.FINANCEIRO), { metodo: 'PIX', observacao: 'PIX na loja' });
  const contrato = (await api('GET', '/me/contratos', base.clienteToken)).json()[0] as { id: string };
  await api('POST', `/me/contratos/${contrato.id}/assinar`, base.clienteToken, { leituraCompleta: true, aceite: true, assinaturaBase64: PNG_B64, dispositivo: 'Teste' });
  const fotos = await Promise.all(POSICOES.map(async (posicao) => ({ posicao, storageKey: await uploadFoto(ctx, base.tokenPara(Role.VISTORIADOR)) })));
  const entrega = await api('POST', '/vistorias', base.tokenPara(Role.VISTORIADOR), { locacaoId, tipo: 'ENTREGA', chassiConferido: moto.chassi, checklistItens: CHECKLIST_OK, fotos, bateriaPercentual: 90, hodometroKm: 12, assinaturaClienteBase64: PNG_B64 });
  expect(entrega.statusCode, entrega.body).toBe(201);
  return { moto, locacaoId };
}

describe('renovação pelo app', () => {
  it('renovar → assinar aditivo → pagar: o fim da locação avança e o app mostra a data nova', async () => {
    const { locacaoId } = await locacaoAtiva();
    const original = await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } });
    const antes = (await api('GET', '/me/locacao-atual', base.clienteToken)).json();
    expect(new Date(antes.locacao.dataFimEfetiva ?? antes.locacao.dataFim).getTime()).toBe(original.dataFim.getTime());

    // 1. Cliente toca "Renovar e pagar" (mesmo corpo que a tela envia).
    const renov = await api('POST', `/me/locacoes/${locacaoId}/renovar`, base.clienteToken, { planoId: base.plano.id });
    expect(renov.statusCode, renov.body).toBe(201);
    const r = renov.json() as { id: string; dataInicio: string; dataFim: string; pagamentos?: Array<{ id: string }> };
    expect(new Date(r.dataInicio).getTime()).toBe(original.dataFim.getTime());
    expect(new Date(r.dataFim).getTime() - new Date(r.dataInicio).getTime()).toBe(7 * 86_400_000);

    // 2. Aditivo aparece para assinar e é assinado no app.
    const aditivo = ((await api('GET', '/me/contratos', base.clienteToken)).json() as Array<{ id: string; tipo: string; status: string }>).find((c) => c.tipo === 'ADITIVO');
    expect(aditivo).toMatchObject({ status: 'PENDENTE' });
    const ass = await api('POST', `/me/contratos/${aditivo!.id}/assinar`, base.clienteToken, { leituraCompleta: true, aceite: true, assinaturaBase64: PNG_B64, dispositivo: 'Teste' });
    expect(ass.statusCode, ass.body).toBeLessThan(300);

    // Sem pagamento, a renovação ainda não vale.
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('PENDENTE_PAGAMENTO');
    const meio = (await api('GET', '/me/locacao-atual', base.clienteToken)).json();
    expect(new Date(meio.locacao.dataFimEfetiva ?? meio.locacao.dataFim).getTime()).toBe(original.dataFim.getTime());

    // 3. Pagamento confirmado → renovação ATIVA e fim efetivo +7 dias.
    const fatura = ((await api('GET', '/me/pagamentos', base.clienteToken)).json() as Array<{ id: string; status: string; locacaoId?: string }>).find((p) => p.status === 'PENDENTE');
    expect(fatura).toBeDefined();
    const baixa = await api('POST', `/pagamentos/${fatura!.id}/baixa-manual`, base.tokenPara(Role.FINANCEIRO), { metodo: 'PIX', observacao: 'PIX renovação' });
    expect(baixa.statusCode, baixa.body).toBeLessThan(300);
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('ATIVA');
    const depois = (await api('GET', '/me/locacao-atual', base.clienteToken)).json();
    expect(depois.locacao.id).toBe(locacaoId);
    expect(new Date(depois.locacao.dataFimEfetiva).getTime()).toBe(original.dataFim.getTime() + 7 * 86_400_000);
  });
});
