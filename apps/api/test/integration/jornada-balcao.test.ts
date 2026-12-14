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

const api = (method: 'GET' | 'POST', url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload ? { payload } : {}) });

/**
 * Jornada da primeira locação em produção: cliente cadastrado no balcão, pagamento recebido na loja (baixa manual),
 * contrato assinado no app e moto entregue na vistoria. Usa as mesmas chamadas e corpos que o app faz.
 */
describe('jornada de balcão (cadastro no painel → app → entrega)', () => {
  it('cadastro com selfie no balcão, senha pelo link, assinatura no app e entrega', async () => {
    const atendente = base.tokenPara(Role.ATENDIMENTO);
    const moto = await criarMoto(ctx, base.tenant.id);

    // 1. Painel: cadastro + selfie no balcão aprova o KYC na hora.
    const cad = await api('POST', '/clientes', atendente, {
      nome: 'João Balcão', email: 'joao@teste.com', cpf: '529.982.247-25', telefone: '34988887777', dataNascimento: '1992-03-04', consentimentoPresencial: true,
    });
    expect(cad.statusCode).toBe(201);
    const { id: clienteId, linkAcesso } = cad.json() as { id: string; linkAcesso: string };
    const mp = multipart(PNG_BUF, 'image/jpeg', 'selfie.jpg');
    const selfie = await ctx.app.inject({ method: 'POST', url: `/api/v1/clientes/${clienteId}/documentos?tipo=SELFIE`, headers: { ...auth(atendente), ...mp.headers }, payload: mp.payload });
    expect(selfie.json()).toMatchObject({ tipo: 'SELFIE', kycAprovado: true });

    // 2. Cliente cria a senha pelo link e entra no app (login por CPF, empresa "slug").
    const token = new URL(linkAcesso).searchParams.get('token')!;
    expect((await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/redefinir-senha', payload: { token, senha: 'senha-do-joao' } })).statusCode).toBe(200);
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { tenantSlug: base.tenant.slug, login: '529.982.247-25', senha: 'senha-do-joao' } });
    expect(login.statusCode).toBe(200);
    const app = login.json().token as string;
    expect((await api('GET', '/me', app)).json()).toMatchObject({ id: clienteId, clienteProfile: { statusKyc: 'APROVADO' } });

    // Telas iniciais do app respondem sem erro antes de existir locação.
    for (const rota of ['/me/locacao-atual', '/me/contratos', '/me/pagamentos', '/me/vistorias', '/me/notificacoes', '/me/chamados', '/me/cartoes', '/me/contatos', '/me/motos-disponiveis', '/planos', '/pagamentos/config-publica']) {
      expect((await api('GET', rota, app)).statusCode, rota).toBe(200);
    }

    // 3. Painel: abre a locação (contrato gerado, moto reservada).
    const loc = await api('POST', '/locacoes', base.tokenPara(Role.OPERACAO), { clienteId, motoId: moto.id, planoId: base.plano.id });
    expect(loc.statusCode).toBe(201);
    const locacaoId = loc.json().id as string;
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('RESERVADA');

    // 4. App mostra a fatura (valor + caução) e o contrato pendente.
    const faturas = (await api('GET', '/me/pagamentos', app)).json() as Array<{ id: string; valorCentavos: number; status: string }>;
    expect(faturas).toEqual([expect.objectContaining({ valorCentavos: 24900 + 30000, status: 'PENDENTE' })]);
    const contratos = (await api('GET', '/me/contratos', app)).json() as Array<{ id: string; status: string }>;
    expect(contratos).toEqual([expect.objectContaining({ status: 'PENDENTE' })]);

    // 5. Pagamento no balcão → baixa manual pelo financeiro.
    const baixa = await api('POST', `/pagamentos/${faturas[0]!.id}/baixa-manual`, base.tokenPara(Role.FINANCEIRO), { metodo: 'PIX', observacao: 'PIX na maquininha da loja' });
    expect(baixa.statusCode).toBe(200);
    expect((await api('GET', '/me/pagamentos', app)).json()[0].status).toBe('PAGO');

    // 6. App: lê o PDF e assina (corpo idêntico ao do app: assinatura e selfie em data URI, geolocalização, aparelho).
    const pdf = await api('GET', `/me/contratos/${contratos[0]!.id}/pdf`, app);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.json().url).toEqual(expect.any(String));
    const ass = await api('POST', `/me/contratos/${contratos[0]!.id}/assinar`, app, {
      leituraCompleta: true, aceite: true, assinaturaBase64: PNG_B64, selfieBase64: PNG_B64.replace('image/png', 'image/jpeg'), lat: -18.91, lng: -48.27, dispositivo: 'Samsung SM-A155M (Android 14)',
    });
    expect(ass.statusCode).toBe(200);
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('PENDENTE_VISTORIA');

    // 7. Vistoria de entrega no painel → locação ATIVA, moto LOCADA.
    const fotos = await Promise.all(POSICOES.map(async (posicao) => ({ posicao, storageKey: await uploadFoto(ctx, base.tokenPara(Role.VISTORIADOR)) })));
    const entrega = await api('POST', '/vistorias', base.tokenPara(Role.VISTORIADOR), {
      locacaoId, tipo: 'ENTREGA', chassiConferido: moto.chassi, checklistItens: CHECKLIST_OK, fotos, bateriaPercentual: 90, hodometroKm: 12, assinaturaClienteBase64: PNG_B64,
    });
    expect(entrega.statusCode).toBe(201);
    expect((await ctx.prisma.locacao.findUniqueOrThrow({ where: { id: locacaoId } })).status).toBe('ATIVA');
    expect((await ctx.prisma.moto.findUniqueOrThrow({ where: { id: moto.id } })).status).toBe('LOCADA');

    // 8. App depois da entrega: minha moto, contrato assinado e vistoria visível.
    expect((await api('GET', '/me/locacao-atual', app)).json()).toMatchObject({ situacao: 'ATIVA' });
    expect((await api('GET', '/me/contratos', app)).json()[0].status).toBe('ASSINADO');
    expect(((await api('GET', '/me/vistorias', app)).json() as unknown[]).length).toBe(1);
  });
});
