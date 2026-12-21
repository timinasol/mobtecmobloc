-- CreateEnum
CREATE TYPE "StatusCobrancaMaquininha" AS ENUM ('AGUARDANDO', 'PAGA', 'CANCELADA', 'EXPIRADA', 'ERRO');

-- CreateEnum
CREATE TYPE "FormaMaquininha" AS ENUM ('CREDITO', 'DEBITO', 'PIX');

-- CreateTable
CREATE TABLE "cobrancas_maquininha" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "pagamentoId" TEXT NOT NULL,
    "provedor" TEXT NOT NULL DEFAULT 'cielo',
    "pedidoId" TEXT,
    "terminal" TEXT,
    "forma" "FormaMaquininha",
    "parcelas" INTEGER NOT NULL DEFAULT 1,
    "valorCentavos" INTEGER NOT NULL,
    "status" "StatusCobrancaMaquininha" NOT NULL DEFAULT 'AGUARDANDO',
    "formaPaga" "FormaMaquininha",
    "parcelasPagas" INTEGER,
    "valorPagoCentavos" INTEGER,
    "bandeira" TEXT,
    "cartaoFinal" TEXT,
    "autorizacao" TEXT,
    "nsu" TEXT,
    "terminalPago" TEXT,
    "pagaEm" TIMESTAMP(3),
    "baixadaEm" TIMESTAMP(3),
    "erro" TEXT,
    "resposta" JSONB,
    "criadoPorId" TEXT,
    "sincronizadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cobrancas_maquininha_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cobrancas_maquininha_pedidoId_key" ON "cobrancas_maquininha"("pedidoId");

-- CreateIndex
CREATE INDEX "cobrancas_maquininha_tenantId_status_idx" ON "cobrancas_maquininha"("tenantId", "status");

-- CreateIndex
CREATE INDEX "cobrancas_maquininha_pagamentoId_idx" ON "cobrancas_maquininha"("pagamentoId");

-- AddForeignKey
ALTER TABLE "cobrancas_maquininha" ADD CONSTRAINT "cobrancas_maquininha_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_maquininha" ADD CONSTRAINT "cobrancas_maquininha_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "pagamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

