-- Mobloc — migration inicial (Fase 1)
-- PostGIS é necessário para cercas virtuais e consultas geográficas.

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS postgis;

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'ADMIN', 'FINANCEIRO', 'OPERACAO', 'ATENDIMENTO', 'VISTORIADOR', 'CLIENTE');

-- CreateEnum
CREATE TYPE "StatusMoto" AS ENUM ('DISPONIVEL', 'RESERVADA', 'LOCADA', 'MANUTENCAO', 'BLOQUEADA', 'SINISTRADA', 'INATIVA');

-- CreateEnum
CREATE TYPE "TipoPlano" AS ENUM ('DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL', 'PERSONALIZADO');

-- CreateEnum
CREATE TYPE "StatusLocacao" AS ENUM ('PENDENTE_ASSINATURA', 'PENDENTE_VISTORIA', 'ATIVA', 'VENCIDA', 'ENCERRADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "StatusPagamento" AS ENUM ('PENDENTE', 'PAGO', 'ATRASADO', 'ESTORNADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "MetodoPagamento" AS ENUM ('PIX', 'CARTAO', 'BOLETO', 'DINHEIRO');

-- CreateEnum
CREATE TYPE "TipoVistoria" AS ENUM ('ENTREGA', 'DEVOLUCAO');

-- CreateEnum
CREATE TYPE "TipoComando" AS ENUM ('BLOQUEIO', 'DESBLOQUEIO');

-- CreateEnum
CREATE TYPE "OrigemComando" AS ENUM ('SISTEMA', 'USUARIO');

-- CreateEnum
CREATE TYPE "StatusComando" AS ENUM ('ENVIADO', 'CONFIRMADO', 'FALHOU', 'AGENDADO');

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "cnpj" TEXT NOT NULL,
    "configuracoes" JSONB NOT NULL DEFAULT '{}',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "cpf" TEXT,
    "telefone" TEXT,
    "senhaHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'CLIENTE',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "chassi" TEXT NOT NULL,
    "numeroMotor" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "marca" TEXT NOT NULL,
    "cor" TEXT NOT NULL,
    "ano" INTEGER NOT NULL,
    "imeiRastreador" TEXT,
    "trackerDeviceId" INTEGER,
    "status" "StatusMoto" NOT NULL DEFAULT 'DISPONIVEL',
    "bateriaAtual" INTEGER,
    "ultimaLat" DECIMAL(10,7),
    "ultimaLng" DECIMAL(10,7),
    "ultimaPosicaoGeo" geography(Point,4326),
    "ignicao" BOOLEAN,
    "velocidadeKmh" DOUBLE PRECISION,
    "ultimaComunicacaoEm" TIMESTAMP(3),
    "bloqueada" BOOLEAN NOT NULL DEFAULT false,
    "hodometroKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "motos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoPlano" NOT NULL,
    "duracaoDias" INTEGER NOT NULL,
    "valorCentavos" INTEGER NOT NULL,
    "caucaoCentavos" INTEGER NOT NULL DEFAULT 0,
    "franquiaKm" INTEGER,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "planos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locacoes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "motoId" TEXT NOT NULL,
    "planoId" TEXT NOT NULL,
    "valorCentavos" INTEGER NOT NULL,
    "caucaoCentavos" INTEGER NOT NULL DEFAULT 0,
    "dataInicio" TIMESTAMP(3) NOT NULL,
    "dataFim" TIMESTAMP(3) NOT NULL,
    "status" "StatusLocacao" NOT NULL DEFAULT 'PENDENTE_ASSINATURA',
    "statusPagamento" "StatusPagamento" NOT NULL DEFAULT 'PENDENTE',
    "locacaoOrigemId" TEXT,
    "observacoes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "locacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagamentos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "locacaoId" TEXT NOT NULL,
    "valorCentavos" INTEGER NOT NULL,
    "vencimento" TIMESTAMP(3) NOT NULL,
    "pagoEm" TIMESTAMP(3),
    "metodo" "MetodoPagamento" NOT NULL,
    "status" "StatusPagamento" NOT NULL DEFAULT 'PENDENTE',
    "gatewayId" TEXT,
    "gatewayPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pagamentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vistorias" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "locacaoId" TEXT NOT NULL,
    "motoId" TEXT NOT NULL,
    "chassiConferido" TEXT NOT NULL,
    "tipo" "TipoVistoria" NOT NULL,
    "checklistItens" JSONB NOT NULL DEFAULT '[]',
    "bateriaPercentual" INTEGER,
    "hodometroKm" DOUBLE PRECISION,
    "assinaturaClienteUrl" TEXT,
    "vistoriadorId" TEXT NOT NULL,
    "realizadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vistorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vistoria_fotos" (
    "id" TEXT NOT NULL,
    "vistoriaId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "posicao" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vistoria_fotos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logs_rastreamento" (
    "id" BIGSERIAL NOT NULL,
    "tenantId" TEXT NOT NULL,
    "motoId" TEXT NOT NULL,
    "imei" TEXT NOT NULL,
    "lat" DECIMAL(10,7) NOT NULL,
    "lng" DECIMAL(10,7) NOT NULL,
    "geo" geography(Point,4326),
    "velocidadeKmh" DOUBLE PRECISION,
    "ignicao" BOOLEAN,
    "bateria" INTEGER,
    "eventoTipo" TEXT,
    "payloadBruto" JSONB NOT NULL,
    "fixTime" TIMESTAMP(3) NOT NULL,
    "recebidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "logs_rastreamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comandos_rastreador" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "motoId" TEXT NOT NULL,
    "imei" TEXT NOT NULL,
    "tipo" "TipoComando" NOT NULL,
    "origem" "OrigemComando" NOT NULL,
    "usuarioId" TEXT,
    "motivo" TEXT NOT NULL,
    "status" "StatusComando" NOT NULL,
    "respostaProvedor" JSONB,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comandos_rastreador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "usuarioId" TEXT,
    "acao" TEXT NOT NULL,
    "entidade" TEXT NOT NULL,
    "entidadeId" TEXT NOT NULL,
    "antes" JSONB,
    "depois" JSONB,
    "ip" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_cnpj_key" ON "tenants"("cnpj");

-- CreateIndex
CREATE INDEX "users_tenantId_role_idx" ON "users"("tenantId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenantId_email_key" ON "users"("tenantId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenantId_cpf_key" ON "users"("tenantId", "cpf");

-- CreateIndex
CREATE UNIQUE INDEX "motos_imeiRastreador_key" ON "motos"("imeiRastreador");

-- CreateIndex
CREATE INDEX "motos_tenantId_status_idx" ON "motos"("tenantId", "status");

-- CreateIndex
CREATE INDEX "motos_trackerDeviceId_idx" ON "motos"("trackerDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "motos_tenantId_chassi_key" ON "motos"("tenantId", "chassi");

-- CreateIndex
CREATE UNIQUE INDEX "motos_tenantId_numeroMotor_key" ON "motos"("tenantId", "numeroMotor");

-- CreateIndex
CREATE INDEX "planos_tenantId_ativo_idx" ON "planos"("tenantId", "ativo");

-- CreateIndex
CREATE INDEX "locacoes_tenantId_status_idx" ON "locacoes"("tenantId", "status");

-- CreateIndex
CREATE INDEX "locacoes_tenantId_clienteId_idx" ON "locacoes"("tenantId", "clienteId");

-- CreateIndex
CREATE INDEX "locacoes_motoId_status_idx" ON "locacoes"("motoId", "status");

-- CreateIndex
CREATE INDEX "locacoes_dataFim_idx" ON "locacoes"("dataFim");

-- CreateIndex
CREATE UNIQUE INDEX "pagamentos_gatewayId_key" ON "pagamentos"("gatewayId");

-- CreateIndex
CREATE INDEX "pagamentos_tenantId_status_vencimento_idx" ON "pagamentos"("tenantId", "status", "vencimento");

-- CreateIndex
CREATE INDEX "pagamentos_locacaoId_idx" ON "pagamentos"("locacaoId");

-- CreateIndex
CREATE INDEX "vistorias_tenantId_motoId_idx" ON "vistorias"("tenantId", "motoId");

-- CreateIndex
CREATE UNIQUE INDEX "vistorias_locacaoId_tipo_key" ON "vistorias"("locacaoId", "tipo");

-- CreateIndex
CREATE INDEX "vistoria_fotos_vistoriaId_idx" ON "vistoria_fotos"("vistoriaId");

-- CreateIndex
CREATE INDEX "logs_rastreamento_motoId_fixTime_idx" ON "logs_rastreamento"("motoId", "fixTime");

-- CreateIndex
CREATE UNIQUE INDEX "logs_rastreamento_imei_fixTime_key" ON "logs_rastreamento"("imei", "fixTime");

-- CreateIndex
CREATE INDEX "comandos_rastreador_tenantId_motoId_criadoEm_idx" ON "comandos_rastreador"("tenantId", "motoId", "criadoEm");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_entidade_entidadeId_idx" ON "audit_logs"("tenantId", "entidade", "entidadeId");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_criadoEm_idx" ON "audit_logs"("tenantId", "criadoEm");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motos" ADD CONSTRAINT "motos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planos" ADD CONSTRAINT "planos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locacoes" ADD CONSTRAINT "locacoes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locacoes" ADD CONSTRAINT "locacoes_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locacoes" ADD CONSTRAINT "locacoes_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locacoes" ADD CONSTRAINT "locacoes_planoId_fkey" FOREIGN KEY ("planoId") REFERENCES "planos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locacoes" ADD CONSTRAINT "locacoes_locacaoOrigemId_fkey" FOREIGN KEY ("locacaoOrigemId") REFERENCES "locacoes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_locacaoId_fkey" FOREIGN KEY ("locacaoId") REFERENCES "locacoes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vistorias" ADD CONSTRAINT "vistorias_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vistorias" ADD CONSTRAINT "vistorias_locacaoId_fkey" FOREIGN KEY ("locacaoId") REFERENCES "locacoes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vistorias" ADD CONSTRAINT "vistorias_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vistorias" ADD CONSTRAINT "vistorias_vistoriadorId_fkey" FOREIGN KEY ("vistoriadorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vistoria_fotos" ADD CONSTRAINT "vistoria_fotos_vistoriaId_fkey" FOREIGN KEY ("vistoriaId") REFERENCES "vistorias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "logs_rastreamento" ADD CONSTRAINT "logs_rastreamento_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "logs_rastreamento" ADD CONSTRAINT "logs_rastreamento_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comandos_rastreador" ADD CONSTRAINT "comandos_rastreador_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comandos_rastreador" ADD CONSTRAINT "comandos_rastreador_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comandos_rastreador" ADD CONSTRAINT "comandos_rastreador_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ─── Índices geográficos (GIST) ───────────────────────────
CREATE INDEX "motos_ultimaPosicaoGeo_gist" ON "motos" USING GIST ("ultimaPosicaoGeo");
CREATE INDEX "logs_rastreamento_geo_gist" ON "logs_rastreamento" USING GIST ("geo");

-- ─── Regras de integridade que o Prisma não expressa ──────
ALTER TABLE "motos" ADD CONSTRAINT "motos_chassi_vin_check" CHECK ("chassi" ~ '^[A-HJ-NPR-Z0-9]{17}$');
ALTER TABLE "motos" ADD CONSTRAINT "motos_bateria_check" CHECK ("bateriaAtual" IS NULL OR "bateriaAtual" BETWEEN 0 AND 100);
ALTER TABLE "planos" ADD CONSTRAINT "planos_valores_check" CHECK ("valorCentavos" >= 0 AND "caucaoCentavos" >= 0 AND "duracaoDias" > 0);
ALTER TABLE "locacoes" ADD CONSTRAINT "locacoes_datas_check" CHECK ("dataFim" > "dataInicio");
