/**
 * Primeira instalação em produção: cria a empresa (tenant) e o administrador.
 * Idempotente — rodar de novo não duplica nada nem troca a senha existente.
 *
 *   docker compose -f docker-compose.prod.yml run --rm \
 *     -e BOOTSTRAP_ADMIN_EMAIL=voce@empresa.com.br -e BOOTSTRAP_ADMIN_SENHA='...' \
 *     api node dist/bootstrap.js
 */
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { TENANT_CONFIG_PADRAO } from '@mobloc/shared';
import { createPrismaClient } from '@/lib/prisma';

const entrada = z.object({
  DATABASE_URL: z.string().url(),
  BOOTSTRAP_TENANT_NOME: z.string().min(2).default('Mobloc Locação de Motos Elétricas'),
  BOOTSTRAP_TENANT_SLUG: z.string().regex(/^[a-z0-9-]{2,40}$/).default('mobloc'),
  BOOTSTRAP_TENANT_CNPJ: z.string().regex(/^\d{14}$/, 'CNPJ com 14 dígitos, só números'),
  BOOTSTRAP_ADMIN_NOME: z.string().min(2).default('Administrador'),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email(),
  BOOTSTRAP_ADMIN_SENHA: z.string().min(12, 'Use uma senha com pelo menos 12 caracteres'),
});

async function main() {
  const cfg = entrada.parse(process.env);
  const prisma = createPrismaClient(cfg.DATABASE_URL);
  try {
    const tenant =
      (await prisma.tenant.findUnique({ where: { slug: cfg.BOOTSTRAP_TENANT_SLUG } })) ??
      (await prisma.tenant.create({
        data: { nome: cfg.BOOTSTRAP_TENANT_NOME, cnpj: cfg.BOOTSTRAP_TENANT_CNPJ, slug: cfg.BOOTSTRAP_TENANT_SLUG, configuracoes: TENANT_CONFIG_PADRAO },
      }));
    const email = cfg.BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const existente = await prisma.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } } });
    if (existente) {
      console.log(`Empresa "${tenant.nome}" (${tenant.slug}) e administrador ${email} já existem — nada alterado.`);
      return;
    }
    await prisma.user.create({
      data: { tenantId: tenant.id, nome: cfg.BOOTSTRAP_ADMIN_NOME, email, senhaHash: await bcrypt.hash(cfg.BOOTSTRAP_ADMIN_SENHA, 10), role: 'ADMIN' },
    });
    console.log(`Pronto: empresa "${tenant.nome}" (${tenant.slug}) e administrador ${email} criados.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof z.ZodError ? err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n') : err);
  process.exit(1);
});
