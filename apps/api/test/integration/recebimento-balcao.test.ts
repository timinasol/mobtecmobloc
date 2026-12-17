import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, resetDb, seedBase, type TestContext } from '../helpers/app';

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

async function faturaAberta() {
  const moto = await criarMoto(ctx, base.tenant.id);
  const loc = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id });
  expect(loc.statusCode, loc.body).toBe(201);
  const l = loc.json() as { id: string; pagamentos: Array<{ id: string; valorCentavos: number }> };
  return { locacaoId: l.id, pag: l.pagamentos[0]! };
}

describe('recebimento no balcão', () => {
  it('dinheiro com troco + cartão de crédito parcelado quitam a fatura e ficam registrados', async () => {
    const { locacaoId, pag } = await faturaAberta();
    const dinheiro = 10000;
    const r = await api('POST', `/pagamentos/${pag.id}/baixa-manual`, base.tokenPara(Role.FINANCEIRO), {
      partes: [
        { metodo: 'DINHEIRO', valorCentavos: dinheiro, valorRecebidoCentavos: dinheiro + 500 },
        { metodo: 'CARTAO', valorCentavos: pag.valorCentavos - dinheiro, tipoCartao: 'CREDITO', parcelas: 3, bandeira: 'Visa', autorizacao: '123456' },
      ],
    });
    expect(r.statusCode, r.body).toBe(200);
    const p = r.json() as { status: string; metodo: string; valorPagoCentavos: number; partes: Array<{ metodo: string; trocoCentavos: number | null; parcelas: number | null; tipoCartao: string | null }> };
    expect(p).toMatchObject({ status: 'PAGO', metodo: 'MULTIPLO', valorPagoCentavos: pag.valorCentavos });
    expect(p.partes).toEqual([
      expect.objectContaining({ metodo: 'DINHEIRO', trocoCentavos: 500 }),
      expect.objectContaining({ metodo: 'CARTAO', tipoCartao: 'CREDITO', parcelas: 3 }),
    ]);
    const loc = (await api('GET', `/locacoes/${locacaoId}`, base.tokenPara(Role.OPERACAO))).json() as { statusPagamento: string };
    expect(loc.statusPagamento).toBe('PAGO');
    const log = await ctx.prisma.auditLog.findFirst({ where: { acao: 'PAGAMENTO_BAIXA_MANUAL', entidadeId: pag.id } });
    expect(JSON.stringify(log?.depois)).toContain('Cartão de crédito 3x (Visa)');
  });

  it('total que não fecha é recusado sem observação; com observação vira desconto', async () => {
    const { pag } = await faturaAberta();
    const fin = base.tokenPara(Role.FINANCEIRO);
    const falta = await api('POST', `/pagamentos/${pag.id}/baixa-manual`, fin, { partes: [{ metodo: 'PIX', valorCentavos: pag.valorCentavos - 1000 }] });
    expect(falta.statusCode).toBe(422);
    expect(falta.json().error.code).toBe('RECEBIMENTO_NAO_FECHA');
    const desconto = await api('POST', `/pagamentos/${pag.id}/baixa-manual`, fin, { partes: [{ metodo: 'PIX', valorCentavos: pag.valorCentavos - 1000 }], observacao: 'Desconto de R$ 10 autorizado pelo gerente' });
    expect(desconto.statusCode, desconto.body).toBe(200);
    expect(desconto.json()).toMatchObject({ status: 'PAGO', metodo: 'PIX', valorPagoCentavos: pag.valorCentavos - 1000 });
    const deNovo = await api('POST', `/pagamentos/${pag.id}/baixa-manual`, fin, { metodo: 'PIX' });
    expect(deNovo.json().error.code).toBe('PAGAMENTO_JA_PAGO');
  });

  it('débito não parcela e boleto não é aceito', async () => {
    const { pag } = await faturaAberta();
    const fin = base.tokenPara(Role.FINANCEIRO);
    expect((await api('POST', `/pagamentos/${pag.id}/baixa-manual`, fin, { partes: [{ metodo: 'CARTAO', valorCentavos: pag.valorCentavos, tipoCartao: 'DEBITO', parcelas: 2 }] })).statusCode).toBe(400);
    expect((await api('POST', `/pagamentos/${pag.id}/baixa-manual`, fin, { metodo: 'BOLETO' })).statusCode).toBe(400);
  });
});
