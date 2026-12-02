-- Cadastro de moto espelhando o Traccar: Nome, Identificador, CPF/CNPJ do pagador, Nº Nota, Chassi.

-- Nome: preenche as motos existentes com "<modelo> <final do chassi>".
ALTER TABLE "motos" ADD COLUMN "nome" TEXT;
UPDATE "motos" SET "nome" = TRIM(COALESCE(NULLIF("modelo", ''), 'Moto') || ' ' || RIGHT("chassi", 6)) WHERE "nome" IS NULL;
ALTER TABLE "motos" ALTER COLUMN "nome" SET NOT NULL;

ALTER TABLE "motos" ADD COLUMN "cpfCnpjPagador" TEXT;
ALTER TABLE "motos" ADD COLUMN "numeroNota" TEXT;

-- Campos que o Traccar não tem passam a ser opcionais.
ALTER TABLE "motos" ALTER COLUMN "numeroMotor" DROP NOT NULL;
ALTER TABLE "motos" ALTER COLUMN "modelo" SET DEFAULT '';
ALTER TABLE "motos" ALTER COLUMN "marca" SET DEFAULT 'Mobloc';
ALTER TABLE "motos" ALTER COLUMN "cor" SET DEFAULT '';
