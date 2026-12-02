/**
 * Seed de desenvolvimento: 1 tenant, usuários de todos os perfis, 1 cliente, 2 planos e 3 motos.
 * Idempotente (upsert) — pode rodar várias vezes.
 *
 *   admin@mobloc.com.br   / mobloc123  (ADMIN)
 *   financeiro@, operacao@, atendimento@, vistoriador@mobloc.com.br / mobloc123
 *   super@mobloc.com.br   / mobloc123  (SUPER_ADMIN — gestão SaaS)
 *   cliente@mobloc.com.br / mobloc123  (CLIENTE, KYC aprovado, CPF 529.982.247-25)
 *   App do cliente: empresa (tenantSlug) = "mobloc"
 * Inclui ponto de retirada e a cerca "Área urbana de Uberlândia".
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { TENANT_CONFIG_PADRAO } from '@mobloc/shared';

const prisma = new PrismaClient();

// Centro de Uberlândia-MG
const PONTOS = [
  { lat: -18.9186, lng: -48.2772 },
  { lat: -18.9113, lng: -48.2622 },
  { lat: -18.9302, lng: -48.2895 },
];

async function main() {
  const senhaHash = await bcrypt.hash('mobloc123', 10);

  const tenant = await prisma.tenant.upsert({
    where: { cnpj: '12345678000190' },
    // Bancos criados antes da migration 2 têm slug = id (backfill): garante o slug público.
    update: { slug: 'mobloc' },
    create: { nome: 'Mobloc Locação de Motos Elétricas', cnpj: '12345678000190', slug: 'mobloc', configuracoes: TENANT_CONFIG_PADRAO },
  });

  const admin = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'admin@mobloc.com.br' } },
    update: {},
    create: { tenantId: tenant.id, nome: 'Admin Mobloc', email: 'admin@mobloc.com.br', senhaHash, role: 'ADMIN', telefone: '34999990000' },
  });

  // Um usuário por perfil interno (mesma senha) — útil para testar o RBAC no painel.
  for (const role of ['FINANCEIRO', 'OPERACAO', 'ATENDIMENTO', 'VISTORIADOR'] as const) {
    const email = `${role.toLowerCase()}@mobloc.com.br`;
    await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email } },
      update: {},
      create: { tenantId: tenant.id, nome: `${role.charAt(0)}${role.slice(1).toLowerCase()} Mobloc`, email, senhaHash, role },
    });
  }
  const superAdminEmail = 'super@mobloc.com.br';
  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: superAdminEmail } },
    update: {},
    create: { tenantId: tenant.id, nome: 'Super Admin (SaaS)', email: superAdminEmail, senhaHash, role: 'SUPER_ADMIN' },
  });

  const cliente = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'cliente@mobloc.com.br' } },
    update: {},
    create: {
      tenantId: tenant.id,
      nome: 'João da Silva',
      email: 'cliente@mobloc.com.br',
      cpf: '52998224725',
      telefone: '34988887777',
      senhaHash,
      role: 'CLIENTE',
    },
  });

  await prisma.clienteProfile.upsert({
    where: { userId: cliente.id },
    update: {},
    create: {
      tenantId: tenant.id,
      userId: cliente.id,
      statusKyc: 'APROVADO',
      analisadoEm: new Date(),
      score: 700,
      dataNascimento: new Date('1992-05-20'),
      cep: '38400100',
      logradouro: 'Av. João Naves de Ávila',
      numero: '2121',
      bairro: 'Santa Mônica',
      cidade: 'Uberlândia',
      uf: 'MG',
      termosVersao: '2026-12',
      consentimentoLgpdEm: new Date(),
    },
  });

  const pontoCentro = await prisma.pontoRetirada.upsert({
    where: { id: 'seed-ponto-centro' },
    update: {},
    create: { id: 'seed-ponto-centro', tenantId: tenant.id, nome: 'Pátio Centro', endereco: 'Av. Afonso Pena, 1000 — Centro, Uberlândia/MG', lat: -18.9186, lng: -48.2772, telefone: '3432100000', horario: 'Seg–Sáb 8h–18h' },
  });

  // Cerca virtual: área urbana de Uberlândia (alerta ao sair).
  const area = { type: 'Polygon', coordinates: [[[-48.36, -18.98], [-48.2, -18.98], [-48.2, -18.85], [-48.36, -18.85], [-48.36, -18.98]]] };
  const existeCerca = await prisma.geofence.findFirst({ where: { tenantId: tenant.id, nome: 'Área urbana de Uberlândia' } });
  if (!existeCerca) {
    const json = JSON.stringify(area);
    await prisma.$executeRaw`
      INSERT INTO "geofences" ("id", "tenantId", "nome", "tipo", "acao", "geojson", "area", "ativo", "updatedAt")
      VALUES ('seed-cerca-urbana', ${tenant.id}, 'Área urbana de Uberlândia', 'PERMITIDA', 'ALERTA', ${json}::jsonb,
              ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326)::geography, true, NOW())`;
  }

  const planos = [
    { id: 'seed-plano-semanal', nome: 'Semanal', tipo: 'SEMANAL', duracaoDias: 7, valorCentavos: 24900, caucaoCentavos: 30000 },
    { id: 'seed-plano-mensal', nome: 'Mensal', tipo: 'MENSAL', duracaoDias: 30, valorCentavos: 79900, caucaoCentavos: 50000, franquiaKm: 3000 },
  ] as const;
  for (const p of planos) {
    await prisma.plano.upsert({ where: { id: p.id }, update: {}, create: { ...p, tenantId: tenant.id } });
  }

  const motos = [
    { chassi: 'LXYPCKL06R0000001', numeroMotor: 'QS3000W-240001', modelo: 'Volt X3000', marca: 'Mobloc', cor: 'Azul', ano: 2024, imei: '860000000000001', bateria: 92 },
    { chassi: 'LXYPCKL06R0000002', numeroMotor: 'QS3000W-240002', modelo: 'Volt X3000', marca: 'Mobloc', cor: 'Amarela', ano: 2024, imei: '860000000000002', bateria: 64 },
    { chassi: 'LXYPCKL06S0000003', numeroMotor: 'BOSCH2K-250003', modelo: 'Urban 2000', marca: 'Mobloc', cor: 'Preta', ano: 2025, imei: '860000000000003', bateria: 18 },
  ];
  for (const [i, m] of motos.entries()) {
    const ponto = PONTOS[i]!;
    const moto = await prisma.moto.upsert({
      where: { tenantId_chassi: { tenantId: tenant.id, chassi: m.chassi } },
      update: { ultimaComunicacaoEm: new Date() },
      create: {
        tenantId: tenant.id,
        nome: `${m.modelo} ${m.chassi.slice(-6)}`,
        cpfCnpjPagador: '11222333000181',
        chassi: m.chassi,
        numeroMotor: m.numeroMotor,
        modelo: m.modelo,
        marca: m.marca,
        cor: m.cor,
        ano: m.ano,
        imeiRastreador: m.imei,
        status: 'DISPONIVEL',
        bateriaAtual: m.bateria,
        ultimaLat: ponto.lat,
        ultimaLng: ponto.lng,
        ignicao: false,
        velocidadeKmh: 0,
        ultimaComunicacaoEm: new Date(),
        hodometroKm: 120 * (i + 1),
        autonomiaKm: m.modelo === 'Urban 2000' ? 70 : 100,
        potenciaW: m.modelo === 'Urban 2000' ? 2000 : 3000,
        pontoRetiradaId: pontoCentro.id,
        valorDiariaRefCentavos: 3990,
      },
    });
    await prisma.$executeRaw`
      UPDATE "motos" SET "ultimaPosicaoGeo" = ST_SetSRID(ST_MakePoint(${ponto.lng}, ${ponto.lat}), 4326)::geography
      WHERE "id" = ${moto.id}`;
  }

  console.log('✅ Seed concluído');
  console.table([
    { perfil: 'ADMIN', login: admin.email, senha: 'mobloc123' },
    { perfil: 'CLIENTE', login: cliente.email, senha: 'mobloc123' },
  ]);
  console.log(`Tenant: ${tenant.id} • ${planos.length} planos • ${motos.length} motos`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
