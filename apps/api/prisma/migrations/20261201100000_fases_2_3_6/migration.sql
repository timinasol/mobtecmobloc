-- Mobloc — Fases 2, 3 e 6: clientes/KYC, pagamentos (gateway), reservas, contratos, avarias,
-- cercas virtuais (PostGIS), alertas, manutenção, sinistros, atendimento e notificações.

-- CreateEnum
CREATE TYPE "TipoPagamento" AS ENUM ('LOCACAO', 'RENOVACAO', 'RESERVA', 'CAUCAO', 'MULTA', 'AVARIA', 'OUTRO');

-- CreateEnum
CREATE TYPE "StatusKyc" AS ENUM ('PENDENTE', 'EM_ANALISE', 'APROVADO', 'REPROVADO');

-- CreateEnum
CREATE TYPE "TipoDocumento" AS ENUM ('SELFIE', 'RG_FRENTE', 'RG_VERSO', 'CNH', 'COMPROVANTE_RESIDENCIA', 'BOLETIM_OCORRENCIA', 'OUTRO');

-- CreateEnum
CREATE TYPE "StatusReserva" AS ENUM ('AGUARDANDO_PAGAMENTO', 'CONFIRMADA', 'CONVERTIDA', 'EXPIRADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "TipoContrato" AS ENUM ('CONTRATO', 'ADITIVO');

-- CreateEnum
CREATE TYPE "StatusContrato" AS ENUM ('PENDENTE', 'ASSINADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "TipoGeofence" AS ENUM ('PERMITIDA', 'PATIO', 'PROIBIDA');

-- CreateEnum
CREATE TYPE "AcaoGeofence" AS ENUM ('ALERTA', 'BLOQUEIO');

-- CreateEnum
CREATE TYPE "TipoEventoGeofence" AS ENUM ('ENTRADA', 'SAIDA');

-- CreateEnum
CREATE TYPE "TipoAlerta" AS ENUM ('SAIDA_CERCA', 'ENTRADA_AREA_PROIBIDA', 'BATERIA_BAIXA', 'RASTREADOR_OFFLINE', 'MOVIMENTO_SEM_LOCACAO', 'MOVIMENTO_COM_BLOQUEIO', 'BLOQUEIO_PENDENTE', 'INADIMPLENCIA', 'VIOLACAO');

-- CreateEnum
CREATE TYPE "SeveridadeAlerta" AS ENUM ('INFO', 'ATENCAO', 'CRITICO');

-- CreateEnum
CREATE TYPE "TipoManutencao" AS ENUM ('PREVENTIVA', 'CORRETIVA');

-- CreateEnum
CREATE TYPE "StatusManutencao" AS ENUM ('ABERTA', 'EM_ANDAMENTO', 'CONCLUIDA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "TipoSinistro" AS ENUM ('ROUBO', 'FURTO', 'ACIDENTE', 'INCENDIO', 'OUTRO');

-- CreateEnum
CREATE TYPE "StatusSinistro" AS ENUM ('ABERTO', 'EM_ANALISE', 'ENCERRADO');

-- CreateEnum
CREATE TYPE "CategoriaChamado" AS ENUM ('PNEU', 'BATERIA', 'PANE', 'ACIDENTE', 'ROUBO_FURTO', 'OUTRO');

-- CreateEnum
CREATE TYPE "StatusChamado" AS ENUM ('ABERTO', 'EM_ATENDIMENTO', 'RESOLVIDO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "CanalNotificacao" AS ENUM ('PUSH', 'EMAIL', 'WHATSAPP', 'SMS');

-- DropForeignKey
ALTER TABLE "pagamentos" DROP CONSTRAINT "pagamentos_locacaoId_fkey";

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN "slug" TEXT;
UPDATE "tenants" SET "slug" = "id" WHERE "slug" IS NULL;
ALTER TABLE "tenants" ALTER COLUMN "slug" SET NOT NULL;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "expoPushToken" TEXT;

-- AlterTable
ALTER TABLE "motos" ADD COLUMN     "autonomiaKm" INTEGER,
ADD COLUMN     "fotos" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "modeloBateria" TEXT NOT NULL DEFAULT 'LITIO_72V',
ADD COLUMN     "numeroSerieBateria" TEXT,
ADD COLUMN     "pontoRetiradaId" TEXT,
ADD COLUMN     "potenciaW" INTEGER,
ADD COLUMN     "valorDiariaRefCentavos" INTEGER;

-- AlterTable
ALTER TABLE "pagamentos" ADD COLUMN     "baixaManualPorId" TEXT,
ADD COLUMN     "boletoLinhaDigitavel" TEXT,
ADD COLUMN     "boletoUrl" TEXT,
ADD COLUMN     "cobrancaExpiraEm" TIMESTAMP(3),
ADD COLUMN     "descricao" TEXT,
ADD COLUMN     "estornadoEm" TIMESTAMP(3),
ADD COLUMN     "gatewayChargeId" TEXT,
ADD COLUMN     "observacao" TEXT,
ADD COLUMN     "pixQrCode" TEXT,
ADD COLUMN     "pixQrCodeUrl" TEXT,
ADD COLUMN     "reservaId" TEXT,
ADD COLUMN     "tipo" "TipoPagamento" NOT NULL DEFAULT 'LOCACAO',
ADD COLUMN     "valorPagoCentavos" INTEGER,
ALTER COLUMN "locacaoId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "vistorias" ADD COLUMN     "observacoes" TEXT;

-- AlterTable
ALTER TABLE "vistoria_fotos" ADD COLUMN     "storageKey" TEXT;

-- CreateTable
CREATE TABLE "cliente_profiles" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dataNascimento" TIMESTAMP(3),
    "cep" TEXT,
    "logradouro" TEXT,
    "numero" TEXT,
    "complemento" TEXT,
    "bairro" TEXT,
    "cidade" TEXT,
    "uf" TEXT,
    "cnhNumero" TEXT,
    "cnhValidade" TIMESTAMP(3),
    "statusKyc" "StatusKyc" NOT NULL DEFAULT 'PENDENTE',
    "motivoReprovacao" TEXT,
    "analisadoPorId" TEXT,
    "analisadoEm" TIMESTAMP(3),
    "score" INTEGER NOT NULL DEFAULT 500,
    "listaRestritiva" BOOLEAN NOT NULL DEFAULT false,
    "motivoRestricao" TEXT,
    "termosVersao" TEXT,
    "consentimentoLgpdEm" TIMESTAMP(3),
    "gatewayCustomerId" TEXT,
    "anonimizadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cliente_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documentos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipo" "TipoDocumento" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "tamanhoBytes" INTEGER NOT NULL,
    "hashSha256" TEXT NOT NULL,
    "criptografado" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "documentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cartoes_salvos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gatewayCardId" TEXT NOT NULL,
    "bandeira" TEXT,
    "ultimos4" TEXT,
    "validadeMes" INTEGER,
    "validadeAno" INTEGER,
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "cartoes_salvos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eventos_gateway" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "tipo" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "processado" BOOLEAN NOT NULL DEFAULT false,
    "erro" TEXT,
    "recebidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eventos_gateway_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservas" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "motoId" TEXT NOT NULL,
    "planoId" TEXT NOT NULL,
    "status" "StatusReserva" NOT NULL DEFAULT 'AGUARDANDO_PAGAMENTO',
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "locacaoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reservas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contrato_templates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoContrato" NOT NULL DEFAULT 'CONTRATO',
    "versao" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contrato_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contratos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "locacaoId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "tipo" "TipoContrato" NOT NULL,
    "status" "StatusContrato" NOT NULL DEFAULT 'PENDENTE',
    "conteudoRenderizado" TEXT NOT NULL,
    "pdfKey" TEXT NOT NULL,
    "hashSha256" TEXT NOT NULL,
    "pdfAssinadoKey" TEXT,
    "hashAssinadoSha256" TEXT,
    "assinadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contratos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assinaturas_contrato" (
    "id" TEXT NOT NULL,
    "contratoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "hashDocumento" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "dispositivo" TEXT,
    "lat" DECIMAL(10,7),
    "lng" DECIMAL(10,7),
    "assinaturaKey" TEXT NOT NULL,
    "selfieKey" TEXT,
    "leituraCompletaEm" TIMESTAMP(3) NOT NULL,
    "assinadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assinaturas_contrato_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "avarias" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vistoriaId" TEXT NOT NULL,
    "locacaoId" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "valorCentavos" INTEGER NOT NULL,
    "pagamentoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "avarias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pontos_retirada" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "endereco" TEXT NOT NULL,
    "lat" DECIMAL(10,7) NOT NULL,
    "lng" DECIMAL(10,7) NOT NULL,
    "telefone" TEXT,
    "horario" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pontos_retirada_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geofences" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoGeofence" NOT NULL,
    "acao" "AcaoGeofence" NOT NULL DEFAULT 'ALERTA',
    "geojson" JSONB NOT NULL,
    "area" geography(Polygon,4326) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "geofences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moto_geofence_estado" (
    "motoId" TEXT NOT NULL,
    "geofenceId" TEXT NOT NULL,
    "dentro" BOOLEAN NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "moto_geofence_estado_pkey" PRIMARY KEY ("motoId","geofenceId")
);

-- CreateTable
CREATE TABLE "eventos_geofence" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "geofenceId" TEXT NOT NULL,
    "motoId" TEXT NOT NULL,
    "tipo" "TipoEventoGeofence" NOT NULL,
    "lat" DECIMAL(10,7) NOT NULL,
    "lng" DECIMAL(10,7) NOT NULL,
    "ocorridoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "eventos_geofence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alertas" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "motoId" TEXT,
    "tipo" "TipoAlerta" NOT NULL,
    "severidade" "SeveridadeAlerta" NOT NULL DEFAULT 'ATENCAO',
    "mensagem" TEXT NOT NULL,
    "dados" JSONB,
    "resolvido" BOOLEAN NOT NULL DEFAULT false,
    "resolvidoPorId" TEXT,
    "resolvidoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alertas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manutencoes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "motoId" TEXT NOT NULL,
    "tipo" "TipoManutencao" NOT NULL,
    "status" "StatusManutencao" NOT NULL DEFAULT 'ABERTA',
    "descricao" TEXT NOT NULL,
    "oficina" TEXT,
    "custoCentavos" INTEGER NOT NULL DEFAULT 0,
    "pecas" JSONB NOT NULL DEFAULT '[]',
    "hodometroKm" DOUBLE PRECISION,
    "proximaKm" DOUBLE PRECISION,
    "proximaData" TIMESTAMP(3),
    "statusAnteriorMoto" "StatusMoto",
    "abertaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "concluidaEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "manutencoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sinistros" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "motoId" TEXT NOT NULL,
    "locacaoId" TEXT,
    "tipo" "TipoSinistro" NOT NULL,
    "status" "StatusSinistro" NOT NULL DEFAULT 'ABERTO',
    "descricao" TEXT NOT NULL,
    "boletimOcorrencia" TEXT,
    "anexos" JSONB NOT NULL DEFAULT '[]',
    "impactoCentavos" INTEGER NOT NULL DEFAULT 0,
    "ocorridoEm" TIMESTAMP(3) NOT NULL,
    "encerradoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sinistros_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chamados_suporte" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "motoId" TEXT,
    "categoria" "CategoriaChamado" NOT NULL,
    "descricao" TEXT NOT NULL,
    "fotos" JSONB NOT NULL DEFAULT '[]',
    "lat" DECIMAL(10,7),
    "lng" DECIMAL(10,7),
    "status" "StatusChamado" NOT NULL DEFAULT 'ABERTO',
    "atendenteId" TEXT,
    "resposta" TEXT,
    "slaAte" TIMESTAMP(3) NOT NULL,
    "resolvidoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chamados_suporte_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mensagens_chat" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "autorId" TEXT NOT NULL,
    "deAtendente" BOOLEAN NOT NULL,
    "texto" TEXT NOT NULL,
    "anexoKey" TEXT,
    "lidaEm" TIMESTAMP(3),
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mensagens_chat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificacoes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "corpo" TEXT NOT NULL,
    "dados" JSONB,
    "canal" "CanalNotificacao" NOT NULL DEFAULT 'PUSH',
    "chaveDedupe" TEXT,
    "enviadaEm" TIMESTAMP(3),
    "erro" TEXT,
    "lidaEm" TIMESTAMP(3),
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cliente_profiles_userId_key" ON "cliente_profiles"("userId");

-- CreateIndex
CREATE INDEX "cliente_profiles_tenantId_statusKyc_idx" ON "cliente_profiles"("tenantId", "statusKyc");

-- CreateIndex
CREATE INDEX "documentos_tenantId_userId_idx" ON "documentos"("tenantId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "cartoes_salvos_tenantId_gatewayCardId_key" ON "cartoes_salvos"("tenantId", "gatewayCardId");

-- CreateIndex
CREATE UNIQUE INDEX "reservas_locacaoId_key" ON "reservas"("locacaoId");

-- CreateIndex
CREATE INDEX "reservas_tenantId_status_expiraEm_idx" ON "reservas"("tenantId", "status", "expiraEm");

-- CreateIndex
CREATE UNIQUE INDEX "contrato_templates_tenantId_tipo_versao_key" ON "contrato_templates"("tenantId", "tipo", "versao");

-- CreateIndex
CREATE INDEX "contratos_tenantId_locacaoId_idx" ON "contratos"("tenantId", "locacaoId");

-- CreateIndex
CREATE UNIQUE INDEX "assinaturas_contrato_contratoId_key" ON "assinaturas_contrato"("contratoId");

-- CreateIndex
CREATE INDEX "avarias_tenantId_locacaoId_idx" ON "avarias"("tenantId", "locacaoId");

-- CreateIndex
CREATE INDEX "geofences_tenantId_ativo_idx" ON "geofences"("tenantId", "ativo");

-- CreateIndex
CREATE INDEX "eventos_geofence_tenantId_ocorridoEm_idx" ON "eventos_geofence"("tenantId", "ocorridoEm");

-- CreateIndex
CREATE INDEX "alertas_tenantId_resolvido_criadoEm_idx" ON "alertas"("tenantId", "resolvido", "criadoEm");

-- CreateIndex
CREATE INDEX "alertas_motoId_tipo_resolvido_idx" ON "alertas"("motoId", "tipo", "resolvido");

-- CreateIndex
CREATE INDEX "manutencoes_tenantId_status_idx" ON "manutencoes"("tenantId", "status");

-- CreateIndex
CREATE INDEX "sinistros_tenantId_status_idx" ON "sinistros"("tenantId", "status");

-- CreateIndex
CREATE INDEX "chamados_suporte_tenantId_status_slaAte_idx" ON "chamados_suporte"("tenantId", "status", "slaAte");

-- CreateIndex
CREATE INDEX "mensagens_chat_tenantId_clienteId_criadaEm_idx" ON "mensagens_chat"("tenantId", "clienteId", "criadaEm");

-- CreateIndex
CREATE INDEX "notificacoes_userId_criadaEm_idx" ON "notificacoes"("userId", "criadaEm");

-- CreateIndex
CREATE UNIQUE INDEX "notificacoes_tenantId_chaveDedupe_key" ON "notificacoes"("tenantId", "chaveDedupe");

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "pagamentos_gatewayChargeId_key" ON "pagamentos"("gatewayChargeId");

-- AddForeignKey
ALTER TABLE "motos" ADD CONSTRAINT "motos_pontoRetiradaId_fkey" FOREIGN KEY ("pontoRetiradaId") REFERENCES "pontos_retirada"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_locacaoId_fkey" FOREIGN KEY ("locacaoId") REFERENCES "locacoes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_reservaId_fkey" FOREIGN KEY ("reservaId") REFERENCES "reservas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cliente_profiles" ADD CONSTRAINT "cliente_profiles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cliente_profiles" ADD CONSTRAINT "cliente_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cartoes_salvos" ADD CONSTRAINT "cartoes_salvos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cartoes_salvos" ADD CONSTRAINT "cartoes_salvos_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eventos_gateway" ADD CONSTRAINT "eventos_gateway_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_locacaoId_fkey" FOREIGN KEY ("locacaoId") REFERENCES "locacoes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contrato_templates" ADD CONSTRAINT "contrato_templates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_locacaoId_fkey" FOREIGN KEY ("locacaoId") REFERENCES "locacoes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "contrato_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assinaturas_contrato" ADD CONSTRAINT "assinaturas_contrato_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "contratos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assinaturas_contrato" ADD CONSTRAINT "assinaturas_contrato_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "avarias" ADD CONSTRAINT "avarias_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "avarias" ADD CONSTRAINT "avarias_vistoriaId_fkey" FOREIGN KEY ("vistoriaId") REFERENCES "vistorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "avarias" ADD CONSTRAINT "avarias_locacaoId_fkey" FOREIGN KEY ("locacaoId") REFERENCES "locacoes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "avarias" ADD CONSTRAINT "avarias_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "pagamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pontos_retirada" ADD CONSTRAINT "pontos_retirada_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geofences" ADD CONSTRAINT "geofences_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moto_geofence_estado" ADD CONSTRAINT "moto_geofence_estado_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moto_geofence_estado" ADD CONSTRAINT "moto_geofence_estado_geofenceId_fkey" FOREIGN KEY ("geofenceId") REFERENCES "geofences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eventos_geofence" ADD CONSTRAINT "eventos_geofence_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eventos_geofence" ADD CONSTRAINT "eventos_geofence_geofenceId_fkey" FOREIGN KEY ("geofenceId") REFERENCES "geofences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eventos_geofence" ADD CONSTRAINT "eventos_geofence_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alertas" ADD CONSTRAINT "alertas_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alertas" ADD CONSTRAINT "alertas_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manutencoes" ADD CONSTRAINT "manutencoes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manutencoes" ADD CONSTRAINT "manutencoes_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sinistros" ADD CONSTRAINT "sinistros_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sinistros" ADD CONSTRAINT "sinistros_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sinistros" ADD CONSTRAINT "sinistros_locacaoId_fkey" FOREIGN KEY ("locacaoId") REFERENCES "locacoes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chamados_suporte" ADD CONSTRAINT "chamados_suporte_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chamados_suporte" ADD CONSTRAINT "chamados_suporte_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chamados_suporte" ADD CONSTRAINT "chamados_suporte_atendenteId_fkey" FOREIGN KEY ("atendenteId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chamados_suporte" ADD CONSTRAINT "chamados_suporte_motoId_fkey" FOREIGN KEY ("motoId") REFERENCES "motos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensagens_chat" ADD CONSTRAINT "mensagens_chat_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensagens_chat" ADD CONSTRAINT "mensagens_chat_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensagens_chat" ADD CONSTRAINT "mensagens_chat_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─── Índice geográfico das cercas ─────────────────────────
CREATE INDEX "geofences_area_gist" ON "geofences" USING GIST ("area");

-- ─── Integridade ──────────────────────────────────────────
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_origem_check" CHECK ("locacaoId" IS NOT NULL OR "reservaId" IS NOT NULL);
ALTER TABLE "avarias" ADD CONSTRAINT "avarias_valor_check" CHECK ("valorCentavos" >= 0);
ALTER TABLE "cliente_profiles" ADD CONSTRAINT "cliente_profiles_score_check" CHECK ("score" BETWEEN 0 AND 1000);
