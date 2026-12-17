-- Log de acesso do usuário (login, logout, senha errada, telas abertas)
CREATE TYPE "TipoAtividade" AS ENUM ('LOGIN', 'LOGIN_FALHOU', 'LOGOUT', 'TELA');

CREATE TABLE "atividades_usuario" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tipo" "TipoAtividade" NOT NULL,
    "descricao" TEXT,
    "ip" TEXT,
    "dispositivo" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "atividades_usuario_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "atividades_usuario_tenantId_usuarioId_criadoEm_idx" ON "atividades_usuario"("tenantId", "usuarioId", "criadoEm");
CREATE INDEX "atividades_usuario_tenantId_criadoEm_idx" ON "atividades_usuario"("tenantId", "criadoEm");

ALTER TABLE "atividades_usuario" ADD CONSTRAINT "atividades_usuario_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "atividades_usuario" ADD CONSTRAINT "atividades_usuario_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
