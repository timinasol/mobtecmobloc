-- Plano que só a equipe usa (não aparece na Área do cliente)
ALTER TABLE "planos" ADD COLUMN "visivelCliente" BOOLEAN NOT NULL DEFAULT true;
