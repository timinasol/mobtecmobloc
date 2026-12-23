-- Exclusão (soft delete) de reservas e vistorias pelo painel, uma ou várias de uma vez.
ALTER TABLE "reservas" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "vistorias" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
