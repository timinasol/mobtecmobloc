-- Integrações configuradas pelo ADMIN da empresa (segredos cifrados em AES-256-GCM).
-- CreateTable
CREATE TABLE "integracoes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provedor" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB NOT NULL DEFAULT '{}',
    "segredos" BYTEA,
    "ultimoTesteEm" TIMESTAMP(3),
    "ultimoTesteOk" BOOLEAN,
    "ultimoTesteMensagem" TEXT,
    "atualizadoPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "integracoes_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE UNIQUE INDEX "integracoes_tenantId_provedor_key" ON "integracoes"("tenantId", "provedor");
-- AddForeignKey
ALTER TABLE "integracoes" ADD CONSTRAINT "integracoes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
