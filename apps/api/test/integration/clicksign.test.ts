import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MockSignatureProvider } from '@/integrations/signature';
import { auth, closeTestContext, createTestContext, criarMoto, PNG_B64, resetDb, seedBase, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;
const clicksign = new MockSignatureProvider();

beforeAll(async () => {
  ctx = await createTestContext({ signature: clicksign });
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  clicksign.envelopes.clear();
  base = await seedBase(ctx);
});

async function abrirLocacao() {
  const moto = await criarMoto(ctx, base.tenant.id);
  const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/locacoes', headers: auth(base.adminToken), payload: { clienteId: base.cliente.id, motoId: moto.id, planoId: base.plano.id } });
  expect(res.statusCode).toBe(201);
  const contrato = await ctx.prisma.contrato.findFirstOrThrow({ where: { locacaoId: res.json().id } });
  return { locacaoId: res.json().id as string, contrato };
}

const webhook = (envelopeId: string, evento: string, extra?: Record<string, unknown>) => {
  const w = clicksign.webhook(envelopeId, evento, extra);
  return ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/assinaturas', headers: w.headers, payload: w.body });
};

describe('assinatura via Clicksign', () => {
  it('abertura envia o contrato para a Clicksign com os dados do cliente', async () => {
    const { contrato } = await abrirLocacao();
    expect(contrato).toMatchObject({ provedorAssinatura: 'CLICKSIGN', status: 'PENDENTE', statusExterno: 'running' });
    const env = clicksign.envelopes.get(contrato.envelopeId!)!;
    expect(env).toMatchObject({ referencia: contrato.id, autenticacao: 'email', signatario: { email: base.cliente.email, cpf: base.cliente.cpf } });
    expect(env.pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('assinatura no app fica bloqueada (é pela Clicksign)', async () => {
    const { contrato } = await abrirLocacao();
    const r = await ctx.app.inject({ method: 'POST', url: `/api/v1/me/contratos/${contrato.id}/assinar`, headers: auth(base.clienteToken), payload: { leituraCompleta: true, aceite: true, assinaturaBase64: PNG_B64 } });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('ASSINATURA_EXTERNA');
  });

  it('webhook sem HMAC válido é recusado', async () => {
    const { contrato } = await abrirLocacao();
    const w = clicksign.webhook(contrato.envelopeId!, 'auto_close');
    const r = await ctx.app.inject({ method: 'POST', url: '/api/v1/webhooks/assinaturas', headers: { ...w.headers, 'content-hmac': 'sha256=errado' }, payload: w.body });
    expect(r.statusCode).toBe(401);
  });

  it('envelope finalizado → PDF assinado salvo, contrato ASSINADO e locação PENDENTE_VISTORIA (idempotente)', async () => {
    const { contrato, locacaoId } = await abrirLocacao();
    const parcial = await webhook(contrato.envelopeId!, 'sign');
    expect(parcial.json()).toEqual({ resultado: 'ASSINATURA_REGISTRADA' });
    const r = await webhook(contrato.envelopeId!, 'auto_close');
    expect(r.json()).toEqual({ resultado: 'ASSINADO' });
    const c = await ctx.prisma.contrato.findUniqueOrThrow({ where: { id: contrato.id } });
    expect(c).toMatchObject({ status: 'ASSINADO', statusExterno: 'closed' });
    expect(c.hashAssinadoSha256).not.toBe(c.hashSha256);
    expect(ctx.storage.arquivos.get(c.pdfAssinadoKey!)!.body.toString()).toContain('assinado via mock');
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('PENDENTE_VISTORIA');
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'CONTRATO_ASSINADO', entidadeId: contrato.id } })).toBe(1);
    // mesmo corpo de novo → duplicado
    const w = clicksign.webhook(contrato.envelopeId!, 'auto_close');
    expect(w.body).not.toBe(''); // corpo novo (occurred_at muda) → processa mas não altera nada
    expect((await webhook(contrato.envelopeId!, 'auto_close')).json().resultado).toBe('SEM_ACAO');
  });

  it('recusa na Clicksign cancela o contrato e avisa a equipe; reenvio gera notificação', async () => {
    const { contrato } = await abrirLocacao();
    const re = await ctx.app.inject({ method: 'POST', url: `/api/v1/me/contratos/${contrato.id}/reenviar`, headers: auth(base.clienteToken) });
    expect(re.statusCode).toBe(200);
    expect(clicksign.envelopes.get(contrato.envelopeId!)!.notificacoes).toBe(2);
    expect((await webhook(contrato.envelopeId!, 'refusal', { reason: 'Dados incorretos' })).json().resultado).toBe('RECUSADO');
    expect(await ctx.prisma.contrato.findUniqueOrThrow({ where: { id: contrato.id } })).toMatchObject({ status: 'CANCELADO', motivoRecusa: 'Dados incorretos' });
  });

  it('cancelar a locação cancela o envelope na Clicksign', async () => {
    const { contrato, locacaoId } = await abrirLocacao();
    const r = await ctx.app.inject({ method: 'POST', url: `/api/v1/locacoes/${locacaoId}/cancelar`, headers: auth(base.adminToken), payload: { motivo: 'Cliente desistiu' } });
    expect(r.statusCode).toBe(200);
    expect(clicksign.envelopes.get(contrato.envelopeId!)!.status).toBe('canceled');
    expect((await ctx.prisma.contrato.findUniqueOrThrow({ where: { id: contrato.id } })).status).toBe('CANCELADO');
  });
});
