-- Recebimento no balcão com várias formas (dinheiro + PIX + cartão) e cartão via maquininha.
ALTER TYPE "MetodoPagamento" ADD VALUE IF NOT EXISTS 'MULTIPLO';

CREATE TYPE "TipoCartao" AS ENUM ('CREDITO', 'DEBITO');

CREATE TABLE "pagamento_partes" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "pagamentoId" TEXT NOT NULL,
  "metodo" "MetodoPagamento" NOT NULL,
  "valorCentavos" INTEGER NOT NULL,
  "tipoCartao" "TipoCartao",
  "parcelas" INTEGER,
  "bandeira" TEXT,
  "autorizacao" TEXT,
  "valorRecebidoCentavos" INTEGER,
  "trocoCentavos" INTEGER,
  "registradoPorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pagamento_partes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pagamento_partes_valor_check" CHECK ("valorCentavos" > 0),
  CONSTRAINT "pagamento_partes_parcelas_check" CHECK ("parcelas" IS NULL OR ("parcelas" BETWEEN 1 AND 24))
);
CREATE INDEX "pagamento_partes_pagamentoId_idx" ON "pagamento_partes"("pagamentoId");
CREATE INDEX "pagamento_partes_tenantId_createdAt_idx" ON "pagamento_partes"("tenantId", "createdAt");
ALTER TABLE "pagamento_partes" ADD CONSTRAINT "pagamento_partes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pagamento_partes" ADD CONSTRAINT "pagamento_partes_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "pagamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
