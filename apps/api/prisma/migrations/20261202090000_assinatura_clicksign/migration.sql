-- Assinatura eletrônica via provedor externo (Clicksign API v3)
-- AlterTable
ALTER TABLE "contratos" ADD COLUMN     "documentoExternoId" TEXT,
ADD COLUMN     "envelopeId" TEXT,
ADD COLUMN     "motivoRecusa" TEXT,
ADD COLUMN     "provedorAssinatura" TEXT NOT NULL DEFAULT 'INTERNO',
ADD COLUMN     "signatarioExternoId" TEXT,
ADD COLUMN     "statusExterno" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "contratos_envelopeId_key" ON "contratos"("envelopeId");

