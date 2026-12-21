-- CreateTable
CREATE TABLE "mensagens_whatsapp" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "waId" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "nome" TEXT,
    "deMim" BOOLEAN NOT NULL,
    "texto" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'texto',
    "clienteId" TEXT,
    "autorId" TEXT,
    "enviadaEm" TIMESTAMP(3) NOT NULL,
    "lidaEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mensagens_whatsapp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mensagens_whatsapp_tenantId_telefone_enviadaEm_idx" ON "mensagens_whatsapp"("tenantId", "telefone", "enviadaEm");

-- CreateIndex
CREATE INDEX "mensagens_whatsapp_tenantId_enviadaEm_idx" ON "mensagens_whatsapp"("tenantId", "enviadaEm");

-- CreateIndex
CREATE UNIQUE INDEX "mensagens_whatsapp_tenantId_waId_key" ON "mensagens_whatsapp"("tenantId", "waId");

-- AddForeignKey
ALTER TABLE "mensagens_whatsapp" ADD CONSTRAINT "mensagens_whatsapp_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensagens_whatsapp" ADD CONSTRAINT "mensagens_whatsapp_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensagens_whatsapp" ADD CONSTRAINT "mensagens_whatsapp_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

