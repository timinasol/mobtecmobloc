import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@mobloc/shared';
import { auth, closeTestContext, createTestContext, criarMoto, imei, resetDb, seedBase, vin, type TestContext } from '../helpers/app';

let ctx: TestContext;
let base: Awaited<ReturnType<typeof seedBase>>;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => closeTestContext(ctx));
beforeEach(async () => {
  await resetDb(ctx.prisma);
  ctx.tracker.reset();
  base = await seedBase(ctx);
});

const novaMoto = () => ({
  nome: `Moto ${Date.now()}`,
  cpfCnpjPagador: '11.222.333/0001-81',
  chassi: vin(),
  numeroMotor: `qs-${Date.now()}`,
  modelo: 'Volt X3000',
  marca: 'Mobloc',
  cor: 'Azul',
  ano: 2025,
  imeiRastreador: imei(),
});

describe('POST /api/v1/motos', () => {
  it('cadastra por chassi, normaliza e resolve o trackerDeviceId', async () => {
    const body = { ...novaMoto(), chassi: vin().toLowerCase() };
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload: body });
    expect(res.statusCode).toBe(201);
    const moto = res.json();
    expect(moto.chassi).toBe(body.chassi.toUpperCase());
    expect(moto.numeroMotor).toBe(body.numeroMotor.toUpperCase());
    expect(moto.status).toBe('DISPONIVEL');
    expect(moto.trackerDeviceId).toEqual(expect.any(Number));
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'MOTO_CRIADA', entidadeId: moto.id } })).toBe(1);
  });

  it('cadastra só com os campos obrigatórios do Traccar (Nome, Identificador, CPF/CNPJ, Chassi) + Nº Nota', async () => {
    const payload = { nome: 'Moto 07', imeiRastreador: 'SN-0007', cpfCnpjPagador: '529.982.247-25', numeroNota: 'NF 1234', chassi: vin() };
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      nome: 'Moto 07',
      imeiRastreador: 'SN-0007',
      cpfCnpjPagador: '52998224725',
      numeroNota: 'NF 1234',
      numeroMotor: null,
      marca: 'Mobloc',
      ano: new Date().getFullYear(),
    });

    const busca = await ctx.app.inject({ method: 'GET', url: '/api/v1/motos?busca=529.982', headers: auth(base.adminToken) });
    expect(busca.json().data.map((m: { nome: string }) => m.nome)).toEqual(['Moto 07']);
  });

  it.each(['nome', 'imeiRastreador', 'cpfCnpjPagador', 'chassi'] as const)('exige %s', async (campo) => {
    const { [campo]: _omitido, ...payload } = novaMoto();
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload });
    expect(res.statusCode).toBe(400);
  });

  it('recusa CPF/CNPJ com dígito verificador errado', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload: { ...novaMoto(), cpfCnpjPagador: '11222333000182' } });
    expect(res.statusCode).toBe(400);
  });

  it('não bloqueia o cadastro se o rastreador falhar ao resolver o deviceId', async () => {
    vi.spyOn(ctx.tracker, 'resolveDeviceId').mockRejectedValueOnce(new Error('Traccar fora do ar'));
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload: novaMoto() });
    expect(res.statusCode).toBe(201);
    expect(res.json().trackerDeviceId).toBeNull();
  });

  it.each(['ABC123', '9BWZZZ377VT00000I', '9BWZZZ377VT0000012'])('rejeita VIN inválido %s', async (chassi) => {
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload: { ...novaMoto(), chassi } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('garante unicidade de chassi, motor e IMEI', async () => {
    const m = novaMoto();
    await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload: m });
    for (const [campo, payload] of [
      ['chassi', { ...novaMoto(), chassi: m.chassi }],
      ['numeroMotor', { ...novaMoto(), numeroMotor: m.numeroMotor }],
      ['imeiRastreador', { ...novaMoto(), imeiRastreador: m.imeiRastreador }],
    ] as const) {
      const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload });
      expect(res.statusCode, campo).toBe(409);
      expect(res.json().error).toMatchObject({ code: 'MOTO_DUPLICADA', details: { campo } });
    }
  });

  it('exige autenticação e perfil adequado', async () => {
    expect((await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', payload: novaMoto() })).statusCode).toBe(401);
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.clienteToken), payload: novaMoto() });
    expect(res.statusCode).toBe(403);
    const vist = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.tokenPara(Role.VISTORIADOR)), payload: novaMoto() });
    expect(vist.statusCode).toBe(403);
  });
});

describe('consultas de motos', () => {
  it('lista com filtros, busca e paginação', async () => {
    await criarMoto(ctx, base.tenant.id);
    await criarMoto(ctx, base.tenant.id, { status: 'MANUTENCAO' });
    const alvo = await criarMoto(ctx, base.tenant.id);

    const todas = await ctx.app.inject({ url: '/api/v1/motos?pageSize=2', headers: auth(base.adminToken) });
    expect(todas.json().meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });

    const manut = await ctx.app.inject({ url: '/api/v1/motos?status=MANUTENCAO', headers: auth(base.adminToken) });
    expect(manut.json().data).toHaveLength(1);

    const busca = await ctx.app.inject({ url: `/api/v1/motos?busca=${alvo.imeiRastreador}`, headers: auth(base.adminToken) });
    expect(busca.json().data.map((m: { id: string }) => m.id)).toEqual([alvo.id]);
  });

  it('busca por id e por chassi', async () => {
    const m = await criarMoto(ctx, base.tenant.id);
    expect((await ctx.app.inject({ url: `/api/v1/motos/${m.id}`, headers: auth(base.adminToken) })).json().chassi).toBe(m.chassi);
    const porChassi = await ctx.app.inject({ url: `/api/v1/motos/chassi/${m.chassi.toLowerCase()}`, headers: auth(base.adminToken) });
    expect(porChassi.json().id).toBe(m.id);
    expect((await ctx.app.inject({ url: '/api/v1/motos/inexistente', headers: auth(base.adminToken) })).statusCode).toBe(404);
  });

  it('isola dados entre tenants', async () => {
    const outro = await seedBase(ctx, 'Outro tenant');
    const m = await criarMoto(ctx, outro.tenant.id);
    expect((await ctx.app.inject({ url: `/api/v1/motos/${m.id}`, headers: auth(base.adminToken) })).statusCode).toBe(404);
    expect((await ctx.app.inject({ url: '/api/v1/motos', headers: auth(base.adminToken) })).json().meta.total).toBe(0);
    const patch = await ctx.app.inject({ method: 'PATCH', url: `/api/v1/motos/${m.id}`, headers: auth(base.adminToken), payload: { cor: 'Rosa' } });
    expect(patch.statusCode).toBe(404);
  });

  it('retorna telemetria ao vivo pelo TrackerService', async () => {
    const m = await criarMoto(ctx, base.tenant.id);
    const res = await ctx.app.inject({ url: `/api/v1/motos/${m.id}/telemetria`, headers: auth(base.adminToken) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ imei: m.imeiRastreador, online: true });
    expect(res.json().latitude).toBeCloseTo(-18.92, 1);
  });
});

describe('PATCH /api/v1/motos/:id e /status', () => {
  it('atualiza dados e audita', async () => {
    const m = await criarMoto(ctx, base.tenant.id);
    const res = await ctx.app.inject({ method: 'PATCH', url: `/api/v1/motos/${m.id}`, headers: auth(base.adminToken), payload: { cor: 'Amarela' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().cor).toBe('Amarela');
    expect(await ctx.prisma.auditLog.count({ where: { acao: 'MOTO_ATUALIZADA' } })).toBe(1);
  });

  it('respeita a máquina de estados', async () => {
    const m = await criarMoto(ctx, base.tenant.id, { status: 'MANUTENCAO' });
    const proibida = await ctx.app.inject({ method: 'PATCH', url: `/api/v1/motos/${m.id}/status`, headers: auth(base.adminToken), payload: { status: 'LOCADA' } });
    expect(proibida.statusCode).toBe(422);
    expect(proibida.json().error).toMatchObject({ code: 'TRANSICAO_STATUS_INVALIDA', details: { de: 'MANUTENCAO', para: 'LOCADA' } });

    const ok = await ctx.app.inject({ method: 'PATCH', url: `/api/v1/motos/${m.id}/status`, headers: auth(base.adminToken), payload: { status: 'DISPONIVEL', motivo: 'Revisão concluída' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe('DISPONIVEL');
  });
});

describe('GET /api/v1/motos/rastreador/dispositivos', () => {
  const url = '/api/v1/motos/rastreador/dispositivos';
  const device = (uniqueId: string, nome: string, extra: Partial<{ online: boolean; desativado: boolean }> = {}) => ({
    deviceId: Number(uniqueId.replace(/\D/g, '').slice(-6)) || 1,
    uniqueId,
    nome,
    online: true,
    ultimaAtualizacao: new Date('2026-12-10T12:00:00.000Z'),
    modelo: null,
    desativado: false,
    ...extra,
  });

  it('lista os devices do Traccar e marca os que já são motos da empresa', async () => {
    const cadastrada = imei();
    ctx.tracker.setDevices([device('5302652', 'Zeta'), device(cadastrada, 'Alfa'), device('999', 'Beta', { desativado: true })]);
    const criada = await ctx.app.inject({ method: 'POST', url: '/api/v1/motos', headers: auth(base.adminToken), payload: { ...novaMoto(), imeiRastreador: cadastrada } });
    expect(criada.statusCode).toBe(201);

    const res = await ctx.app.inject({ method: 'GET', url, headers: auth(base.adminToken) });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.provedor).toBe('mock');
    expect(body.dispositivos.map((d: { uniqueId: string; motoId: string | null }) => [d.uniqueId, d.motoId])).toEqual([
      ['5302652', null],
      [cadastrada, criada.json().id],
      ['999', null],
    ]);
  });

  it('é restrito a quem pode cadastrar motos', async () => {
    const res = await ctx.app.inject({ method: 'GET', url, headers: auth(base.clienteToken) });
    expect(res.statusCode).toBe(403);
  });
});
