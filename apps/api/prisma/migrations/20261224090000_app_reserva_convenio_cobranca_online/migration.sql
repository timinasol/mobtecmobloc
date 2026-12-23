-- AlterEnum
ALTER TYPE "TipoAlerta" ADD VALUE 'LOCACAO_APP';
ALTER TYPE "TipoAlerta" ADD VALUE 'PAGAMENTO_INFORMADO';

-- AlterTable
ALTER TABLE "pagamentos" ADD COLUMN     "comprovanteKey" TEXT,
ADD COLUMN     "informadoPagoEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "planos" ADD COLUMN     "convenioId" TEXT;

-- AlterTable
ALTER TABLE "reservas" ADD COLUMN     "peloApp" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "convenios" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "convenios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "codigos_convenio" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "convenioId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "validoAte" TIMESTAMP(3) NOT NULL,
    "referencia" TEXT,
    "usadoEm" TIMESTAMP(3),
    "usadoPorId" TEXT,
    "criadoPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigos_convenio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acessos_convenio" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "convenioId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "validoAte" TIMESTAMP(3) NOT NULL,
    "origem" TEXT NOT NULL,
    "codigoId" TEXT,
    "liberadoPorId" TEXT,
    "revogadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acessos_convenio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cobrancas_online" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "pagamentoId" TEXT NOT NULL,
    "provedor" TEXT NOT NULL,
    "externoId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "valorCentavos" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AGUARDANDO',
    "detalhes" JSONB,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "pagoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cobrancas_online_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "convenios_tenantId_ativo_idx" ON "convenios"("tenantId", "ativo");

-- CreateIndex
CREATE INDEX "codigos_convenio_convenioId_createdAt_idx" ON "codigos_convenio"("convenioId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "codigos_convenio_tenantId_codigo_key" ON "codigos_convenio"("tenantId", "codigo");

-- CreateIndex
CREATE INDEX "acessos_convenio_tenantId_clienteId_validoAte_idx" ON "acessos_convenio"("tenantId", "clienteId", "validoAte");

-- CreateIndex
CREATE INDEX "cobrancas_online_tenantId_status_idx" ON "cobrancas_online"("tenantId", "status");

-- CreateIndex
CREATE INDEX "cobrancas_online_pagamentoId_idx" ON "cobrancas_online"("pagamentoId");

-- CreateIndex
CREATE UNIQUE INDEX "cobrancas_online_provedor_externoId_key" ON "cobrancas_online"("provedor", "externoId");

-- AddForeignKey
ALTER TABLE "planos" ADD CONSTRAINT "planos_convenioId_fkey" FOREIGN KEY ("convenioId") REFERENCES "convenios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "convenios" ADD CONSTRAINT "convenios_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "codigos_convenio" ADD CONSTRAINT "codigos_convenio_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "codigos_convenio" ADD CONSTRAINT "codigos_convenio_convenioId_fkey" FOREIGN KEY ("convenioId") REFERENCES "convenios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acessos_convenio" ADD CONSTRAINT "acessos_convenio_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acessos_convenio" ADD CONSTRAINT "acessos_convenio_convenioId_fkey" FOREIGN KEY ("convenioId") REFERENCES "convenios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acessos_convenio" ADD CONSTRAINT "acessos_convenio_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_online" ADD CONSTRAINT "cobrancas_online_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_online" ADD CONSTRAINT "cobrancas_online_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "pagamentos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

