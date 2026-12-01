import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { Role } from '@mobloc/shared';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import { createPrismaClient } from '@/lib/prisma';
import { MockTrackerService } from '@/integrations/tracker';

export interface TestContext {
  app: FastifyInstance;
  prisma: PrismaClient;
  tracker: MockTrackerService;
}

export async function createTestContext(): Promise<TestContext> {
  const env = loadEnv();
  const prisma = createPrismaClient(env.DATABASE_URL, []);
  const tracker = new MockTrackerService();
  const app = await buildApp({ env, prisma, tracker, logger: false });
  await app.ready();
  return { app, prisma, tracker };
}

export async function closeTestContext(ctx: TestContext) {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
}

const TABELAS = [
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
    data: { nome, cnpj: String(10_000_000_000_000 + n), configuracoes: { rastreadorOnlineHoras: 24, bateriaMinima: 20 } },
  });
  const admin = await prisma.user.create({
    data: { tenantId: tenant.id, nome: 'Admin', email: `admin${n}@teste.com`, senhaHash: 'x', role: Role.ADMIN },
  });
  const cliente = await prisma.user.create({
    data: { tenantId: tenant.id, nome: 'Cliente', email: `cliente${n}@teste.com`, cpf: String(n).padStart(11, '0'), senhaHash: 'x', role: Role.CLIENTE },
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
  over: Partial<{ status: 'DISPONIVEL' | 'MANUTENCAO' | 'LOCADA'; imeiRastreador: string | null; ultimaComunicacaoEm: Date | null }> = {},
) {
  return ctx.prisma.moto.create({
    data: {
      tenantId,
      chassi: vin(),
      numeroMotor: `MOT-${next()}`,
      modelo: 'Volt X3000',
      marca: 'Mobloc',
      cor: 'Azul',
      ano: 2025,
      imeiRastreador: over.imeiRastreador === undefined ? imei() : over.imeiRastreador,
      status: over.status ?? 'DISPONIVEL',
      ultimaComunicacaoEm: over.ultimaComunicacaoEm === undefined ? new Date() : over.ultimaComunicacaoEm,
    },
  });
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });
