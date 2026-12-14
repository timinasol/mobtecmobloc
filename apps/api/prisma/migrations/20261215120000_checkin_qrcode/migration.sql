-- Check-in pelo QR Code da moto
ALTER TYPE "StatusLocacao" ADD VALUE 'AGUARDANDO_CHECKIN' AFTER 'PENDENTE_VISTORIA';
ALTER TABLE "motos" ADD COLUMN "checkinToken" TEXT;
CREATE UNIQUE INDEX "motos_checkinToken_key" ON "motos"("checkinToken");
ALTER TABLE "locacoes" ADD COLUMN "checkinEm" TIMESTAMP(3);
