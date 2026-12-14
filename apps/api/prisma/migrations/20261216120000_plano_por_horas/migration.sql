ALTER TABLE "planos" ADD COLUMN "duracaoHoras" INTEGER;
ALTER TABLE "planos" ADD CONSTRAINT "planos_duracaoHoras_check" CHECK ("duracaoHoras" IS NULL OR "duracaoHoras" > 0);
