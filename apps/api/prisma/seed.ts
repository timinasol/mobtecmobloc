/**
 * Seed de desenvolvimento: 1 tenant, 1 admin, 1 cliente, 2 planos e 3 motos.
 * Idempotente (upsert) — pode rodar várias vezes.
 *
 *   admin@mobloc.com.br   / mobloc123  (ADMIN)
 *   cliente@mobloc.com.br / mobloc123  (CLIENTE, CPF 529.982.247-25)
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
    update: {},
    create: { nome: 'Mobloc Locação de Motos Elétricas', cnpj: '12345678000190', configuracoes: TENANT_CONFIG_PADRAO },
  });

  const admin = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'admin@mobloc.com.br' } },
    update: {},
    create: { tenantId: tenant.id, nome: 'Admin Mobloc', email: 'admin@mobloc.com.br', senhaHash, role: 'ADMIN', telefone: '34999990000' },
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
