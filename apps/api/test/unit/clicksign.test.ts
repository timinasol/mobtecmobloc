import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ClicksignProvider, normalizarWebhookClicksign } from '@/integrations/signature/clicksign.provider';
import { SignatureProviderError } from '@/integrations/signature';

function provider(handler: (url: string, method: string) => { status: number; body: unknown }) {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body: unknown }> = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method, headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = handler(url, method);
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
  const p = new ClicksignProvider({ baseUrl: 'https://sandbox.clicksign.com/api/v3', accessToken: 'tok-uuid', webhookSecret: 's3gredo', timeoutMs: 1000, fetchImpl });
  return { p, calls };
}

const jsonapi = (type: string, id: string, attributes: Record<string, unknown> = {}) => ({ data: { id, type, attributes } });

describe('ClicksignProvider (API v3)', () => {
  it('cria envelope → documento → signatário → requisitos → ativa → notifica', async () => {
    const { p, calls } = provider((url, method) => {
      if (url.endsWith('/envelopes') && method === 'POST') return { status: 201, body: jsonapi('envelopes', 'env-1', { status: 'draft' }) };
      if (url.endsWith('/documents')) return { status: 201, body: jsonapi('documents', 'doc-1') };
      if (url.endsWith('/signers')) return { status: 201, body: jsonapi('signers', 'sig-1') };
      if (url.endsWith('/requirements')) return { status: 201, body: jsonapi('requirements', 'req') };
      if (method === 'PATCH') return { status: 200, body: jsonapi('envelopes', 'env-1', { status: 'running' }) };
      return { status: 201, body: {} };
    });
    const r = await p.enviarEnvelope({
      referencia: 'contrato-1',
      nome: 'Contrato de locação',
      pdf: Buffer.from('%PDF-1.4 teste'),
      nomeArquivo: 'contrato-1.pdf',
      signatario: { nome: 'Maria', email: 'm@x.com', cpf: '52998224725', telefone: '34991112222', dataNascimento: new Date('1995-04-10') },
      autenticacao: 'whatsapp',
      prazo: new Date('2026-12-10T00:00:00Z'),
    });
    expect(r).toEqual({ envelopeId: 'env-1', documentoId: 'doc-1', signatarioId: 'sig-1', status: 'running' });
    expect(calls.map((c) => `${c.method} ${c.url.replace('https://sandbox.clicksign.com/api/v3/', '')}`)).toEqual([
      'POST envelopes',
      'POST envelopes/env-1/documents',
      'POST envelopes/env-1/signers',
      'POST envelopes/env-1/requirements',
      'POST envelopes/env-1/requirements',
      'PATCH envelopes/env-1',
      'POST envelopes/env-1/notifications',
    ]);
    // Authorization sem "Bearer", JSON:API
    expect(calls[0]!.headers.Authorization).toBe('tok-uuid');
    expect(calls[0]!.headers['Content-Type']).toBe('application/vnd.api+json');
    expect(calls[1]!.body).toMatchObject({ data: { type: 'documents', attributes: { filename: 'contrato-1.pdf', metadata: { contratoId: 'contrato-1' } } } });
    expect((calls[1]!.body as { data: { attributes: { content_base64: string } } }).data.attributes.content_base64).toMatch(/^data:application\/pdf;base64,/);
    expect(calls[2]!.body).toMatchObject({ data: { attributes: { name: 'Maria', documentation: '529.982.247-25', birthday: '1995-04-10', phone_number: '34991112222', has_documentation: true } } });
    expect(calls[3]!.body).toMatchObject({ data: { attributes: { action: 'agree', role: 'sign' }, relationships: { document: { data: { id: 'doc-1' } }, signer: { data: { id: 'sig-1' } } } } });
    expect(calls[4]!.body).toMatchObject({ data: { attributes: { action: 'provide_evidence', auth: 'whatsapp' } } });
    expect(calls[5]!.body).toMatchObject({ data: { id: 'env-1', attributes: { status: 'running' } } });
  });

  it('telefone com 55 vira DDD + número; sem celular válido o link vai por e-mail', async () => {
    const { p, calls } = provider((url, method) => {
      if (url.endsWith('/envelopes') && method === 'POST') return { status: 201, body: jsonapi('envelopes', 'env-2') };
      if (url.endsWith('/documents')) return { status: 201, body: jsonapi('documents', 'doc-2') };
      if (url.endsWith('/signers')) return { status: 201, body: jsonapi('signers', 'sig-2') };
      if (method === 'PATCH') return { status: 200, body: jsonapi('envelopes', 'env-2', { status: 'running' }) };
      return { status: 201, body: jsonapi('x', 'x') };
    });
    const base = { referencia: 'c', nome: 'Contrato', pdf: Buffer.from('%PDF'), nomeArquivo: 'c.pdf', autenticacao: 'whatsapp' as const, prazo: new Date('2026-12-30T00:00:00Z') };
    await p.enviarEnvelope({ ...base, signatario: { nome: 'Ana Souza', email: 'a@x.com', telefone: '5534991112222' } });
    expect(calls[2]!.body).toMatchObject({ data: { attributes: { phone_number: '34991112222', communicate_events: { signature_request: 'whatsapp' } } } });
    calls.length = 0;
    await p.enviarEnvelope({ ...base, signatario: { nome: 'Ana Souza', email: 'a@x.com', telefone: '123' } });
    const signer = calls[2]!.body as { data: { attributes: Record<string, unknown> } };
    expect(signer.data.attributes.phone_number).toBeUndefined();
    expect(signer.data.attributes.communicate_events).toMatchObject({ signature_request: 'email' });
    expect(calls[4]!.body).toMatchObject({ data: { attributes: { action: 'provide_evidence', auth: 'email' } } });
    expect(calls[6]!.body).toEqual({ data: { type: 'notifications', attributes: { message: null } } });
  });

  it('assinatura no app (widget): requisito embedded_signature, sem link nem lembrete da Clicksign', async () => {
    const { p, calls } = provider((url, method) => {
      if (url.endsWith('/envelopes') && method === 'POST') return { status: 201, body: jsonapi('envelopes', 'env-3') };
      if (url.endsWith('/documents')) return { status: 201, body: jsonapi('documents', 'doc-3') };
      if (url.endsWith('/signers')) return { status: 201, body: jsonapi('signers', 'sig-3') };
      if (method === 'PATCH') return { status: 200, body: jsonapi('envelopes', 'env-3', { status: 'running' }) };
      return { status: 201, body: jsonapi('x', 'x') };
    });
    expect(p.widgetEndpoint).toBe('https://sandbox.clicksign.com');
    await p.enviarEnvelope({ referencia: 'c', nome: 'Contrato', pdf: Buffer.from('%PDF'), nomeArquivo: 'c.pdf', autenticacao: 'navegador', prazo: new Date('2026-12-30T00:00:00Z'), signatario: { nome: 'Ana', email: 'a@x.com', telefone: '34991112222' } });
    expect(calls[2]!.body).toMatchObject({ data: { attributes: { communicate_events: { signature_request: 'none', signature_reminder: 'none' } } } });
    expect(calls[4]!.body).toMatchObject({ data: { attributes: { action: 'provide_evidence', auth: 'embedded_signature' } } });
    expect(calls.some((c) => c.url.endsWith('/notifications'))).toBe(false);
  });

  it('cancela pelo documento (o envelope só aceita draft/running) e exclui rascunho sem documento', async () => {
    const { p, calls } = provider(() => ({ status: 200, body: jsonapi('documents', 'doc-1', { status: 'canceled' }) }));
    await p.cancelar('env-1', 'doc-1');
    expect(calls[0]).toMatchObject({ method: 'PATCH', url: 'https://sandbox.clicksign.com/api/v3/envelopes/env-1/documents/doc-1', body: { data: { id: 'doc-1', type: 'documents', attributes: { status: 'canceled' } } } });
    await p.cancelar('env-9', null);
    expect(calls[1]).toMatchObject({ method: 'DELETE', url: 'https://sandbox.clicksign.com/api/v3/envelopes/env-9' });
  });

  it('testa a conexão listando um envelope', async () => {
    const { p, calls } = provider(() => ({ status: 200, body: { data: [], meta: { record_count: 0 } } }));
    await p.testarConexao();
    expect(calls[0]).toMatchObject({ method: 'GET', url: 'https://sandbox.clicksign.com/api/v3/envelopes?page[size]=1' });
  });

  it('traduz erros JSON:API e não repete criação', async () => {
    let n = 0;
    const { p } = provider(() => (n++, { status: 422, body: { errors: [{ detail: 'Nome inválido' }] } }));
    await expect(p.enviarEnvelope({ referencia: 'x', nome: '', pdf: Buffer.from('x'), nomeArquivo: 'x.pdf', signatario: { nome: 'a', email: 'a@a.com' }, autenticacao: 'email', prazo: new Date() })).rejects.toThrow(SignatureProviderError);
    expect(n).toBe(1);
  });

  it('baixa o PDF assinado pelo link do documento', async () => {
    const { p } = provider((url) =>
      url.includes('s3.amazonaws.com') ? { status: 200, body: '%PDF assinado' } : { status: 200, body: { data: { links: { files: { signed: 'https://clicksign-content-sandbox.s3.amazonaws.com/x.pdf' } } } } },
    );
    expect((await p.baixarAssinado('env-1', 'doc-1')).toString()).toBe('%PDF assinado');
  });

  it('valida HMAC-SHA256 do corpo bruto', () => {
    const { p } = provider(() => ({ status: 200, body: {} }));
    const raw = '{"event":{"name":"auto_close"}}';
    const hmac = createHmac('sha256', 's3gredo').update(raw).digest('hex');
    expect(p.validarWebhook(raw, { 'content-hmac': `sha256=${hmac}` })).toBe(true);
    expect(p.validarWebhook(raw + ' ', { 'content-hmac': `sha256=${hmac}` })).toBe(false);
    expect(p.validarWebhook(raw, {})).toBe(false);
  });

  it('aceita a metadata como objeto (formato da API v3)', () => {
    const body = { event: { name: 'auto_close', data: {} }, document: { key: 'doc-7', status: 'closed', metadata: { contratoId: 'c-7' } } };
    expect(normalizarWebhookClicksign(body, JSON.stringify(body))).toMatchObject({ status: 'ASSINADO', documentoId: 'doc-7', referencia: 'c-7' });
  });

  it('normaliza eventos e localiza o contrato pela metadata', () => {
    const body = { event: { name: 'auto_close', data: {} }, document: { key: 'doc-1', metadata: '{"contratoId":"c-1"}' } };
    const raw = JSON.stringify(body);
    expect(normalizarWebhookClicksign(body, raw)).toMatchObject({ nome: 'auto_close', status: 'ASSINADO', documentoId: 'doc-1', referencia: 'c-1' });
    expect(normalizarWebhookClicksign({ event: { name: 'refusal', data: { reason: 'Valor errado' } }, document: [{ key: 'd' }] }, '{}')).toMatchObject({ status: 'RECUSADO', motivo: 'Valor errado' });
    expect(normalizarWebhookClicksign({ event: { name: 'add_image' } }, '{}')).toBeNull();
  });
});
