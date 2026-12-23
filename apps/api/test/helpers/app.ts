import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { Role } from '@mobloc/shared';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import { createPrismaClient } from '@/lib/prisma';
import { MockTrackerService } from '@/integrations/tracker';
import { MockPaymentGateway } from '@/integrations/payment';
import { MemoryStorageService } from '@/integrations/storage';
import type { SignatureProvider } from '@/integrations/signature';
import { EventBus } from '@/lib/events';
import type { NotificationTransports } from '@/integrations/notification';

export interface TestContext {
  app: FastifyInstance;
  prisma: PrismaClient;
  tracker: MockTrackerService;
  payment: MockPaymentGateway;
  storage: MemoryStorageService;
  events: EventBus;
  enviados: Array<{ canal: string; destino: string; titulo: string }>;
}

export async function createTestContext(opts: { signature?: SignatureProvider | null; integracoesFetch?: typeof fetch; env?: Partial<ReturnType<typeof loadEnv>> } = {}): Promise<TestContext> {
  const env = { ...loadEnv(), ...opts.env };
  const prisma = createPrismaClient(env.DATABASE_URL, []);
  const tracker = new MockTrackerService();
  const payment = new MockPaymentGateway();
  const storage = new MemoryStorageService();
  const events = new EventBus();
  const enviados: TestContext['enviados'] = [];
  const notificationTransports: NotificationTransports = {
    push: async (inscricao, titulo) => void enviados.push({ canal: 'PUSH', destino: inscricao.endpoint, titulo }),
    email: async (destino, titulo) => void enviados.push({ canal: 'EMAIL', destino, titulo }),
    whatsapp: async (destino, titulo) => void enviados.push({ canal: 'WHATSAPP', destino, titulo }),
  };
  const app = await buildApp({ env, prisma, tracker, payment, storage, events, notificationTransports, logger: false, realtime: false, signature: opts.signature ?? null, integracoesFetch: opts.integracoesFetch });
  await app.ready();
  return { app, prisma, tracker, payment, storage, events, enviados };
}

export async function closeTestContext(ctx: TestContext) {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
}

const TABELAS = [
  'inscricoes_push',
  'mensagens_whatsapp',
  'cobrancas_maquininha',
  'atividades_usuario',
  'integracoes',
  'eventos_gateway',
  'notificacoes',
  'mensagens_chat',
  'chamados_suporte',
  'sinistros',
  'manutencoes',
  'alertas',
  'eventos_geofence',
  'moto_geofence_estado',
  'geofences',
  'avarias',
  'assinaturas_contrato',
  'contratos',
  'contrato_templates',
  'reservas',
  'cartoes_salvos',
  'documentos',
  'cliente_profiles',
  'pontos_retirada',
  'audit_logs',
  'comandos_rastreador',
  'logs_rastreamento',
  'vistoria_fotos',
  'vistorias',
  'pagamentos',
  'locacoes',
  'planos',
  'motos',
  'users',
  'tenants',
];

export async function resetDb(prisma: PrismaClient) {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABELAS.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

let seq = 0;
const next = () => ++seq;

/** VIN válido e único por chamada. */
export function vin(n = next()): string {
  return `9BWZZZ377VT${String(n).padStart(6, '0')}`;
}

export function imei(n = next()): string {
  return `86${String(n).padStart(13, '0')}`;
}

export async function seedBase(ctx: TestContext, nome = 'Mobloc Teste') {
  const { prisma, app } = ctx;
  const n = next();
  const tenant = await prisma.tenant.create({
    data: { nome, cnpj: String(10_000_000_000_000 + n), slug: `tenant-${n}`, configuracoes: { rastreadorOnlineHoras: 24, bateriaMinima: 20 } },
  });
  const admin = await prisma.user.create({
    data: { tenantId: tenant.id, nome: 'Admin', email: `admin${n}@teste.com`, senhaHash: 'x', role: Role.ADMIN },
  });
  const cliente = await prisma.user.create({
    data: { tenantId: tenant.id, nome: 'Cliente', email: `cliente${n}@teste.com`, cpf: String(n).padStart(11, '0'), senhaHash: 'x', role: Role.CLIENTE, telefone: '34999998888' },
  });
  // Aparelho do cliente inscrito nas notificações do navegador (webapp).
  await prisma.inscricaoPush.create({
    data: { tenantId: tenant.id, userId: cliente.id, endpoint: `https://push.teste/${cliente.id}`, p256dh: 'BTeste-p256dh-chave', auth: 'auth-teste' },
  });
  await prisma.clienteProfile.create({
    data: { tenantId: tenant.id, userId: cliente.id, statusKyc: 'APROVADO', logradouro: 'Av. Rondon Pacheco', numero: '100', bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG', cep: '38400000' },
  });
  const plano = await prisma.plano.create({
    data: { tenantId: tenant.id, nome: 'Semanal', tipo: 'SEMANAL', duracaoDias: 7, valorCentavos: 24900, caucaoCentavos: 30000 },
  });
  const sign = (u: { id: string; role: Role; nome: string }) =>
    app.jwt.sign({ sub: u.id, tenantId: tenant.id, role: u.role, nome: u.nome });

  return {
    tenant,
    admin,
    cliente,
    plano,
    adminToken: sign({ id: admin.id, role: Role.ADMIN, nome: admin.nome }),
    clienteToken: sign({ id: cliente.id, role: Role.CLIENTE, nome: cliente.nome }),
    tokenPara: (role: Role) => sign({ id: admin.id, role, nome: 'Teste' }),
  };
}

export async function criarMoto(
  ctx: TestContext,
  tenantId: string,
  over: Partial<{ status: 'DISPONIVEL' | 'MANUTENCAO' | 'LOCADA'; imeiRastreador: string | null; ultimaComunicacaoEm: Date | null; ignicao: boolean | null; bateriaAtual: number | null }> = {},
) {
  return ctx.prisma.moto.create({
    data: {
      tenantId,
      nome: `Moto ${next()}`,
      cpfCnpjPagador: '52998224725',
      chassi: vin(),
      numeroMotor: `MOT-${next()}`,
      modelo: 'Volt X3000',
      marca: 'Mobloc',
      cor: 'Azul',
      ano: 2025,
      imeiRastreador: over.imeiRastreador === undefined ? imei() : over.imeiRastreador,
      status: over.status ?? 'DISPONIVEL',
      ultimaComunicacaoEm: over.ultimaComunicacaoEm === undefined ? new Date() : over.ultimaComunicacaoEm,
      ...(over.ignicao !== undefined ? { ignicao: over.ignicao } : {}),
      ...(over.bateriaAtual !== undefined ? { bateriaAtual: over.bateriaAtual } : {}),
    },
  });
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });

/** PNG 1×1 válido (assinatura/selfie nos testes). */
export const PNG_B64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/** Corpo multipart/form-data com um arquivo no campo `file`. */
export function multipart(conteudo: Buffer, contentType = 'image/png', nome = 'foto.png') {
  const boundary = '----mobloc' + Math.random().toString(16).slice(2);
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${nome}"\r\nContent-Type: ${contentType}\r\n\r\n`),
    conteudo,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

export const PNG_BUF = Buffer.from(PNG_B64.split(',')[1]!, 'base64');

export async function uploadFoto(ctx: TestContext, token: string, pasta = 'vistorias') {
  const mp = multipart(PNG_BUF);
  const res = await ctx.app.inject({ method: 'POST', url: `/api/v1/uploads?pasta=${pasta}`, headers: { ...auth(token), ...mp.headers }, payload: mp.payload });
  if (res.statusCode !== 201) throw new Error(`upload falhou: ${res.body}`);
  return res.json().storageKey as string;
}

export const CHECKLIST_OK = ['PNEUS', 'FREIOS', 'FAROIS', 'RETROVISORES', 'CARENAGEM', 'BATERIA', 'CARREGADOR', 'CHAVE', 'ACESSORIOS'].map((item) => ({ item, ok: true }));
export const POSICOES = ['FRENTE', 'TRASEIRA', 'LATERAL_ESQUERDA', 'LATERAL_DIREITA', 'PAINEL', 'CHASSI'];
