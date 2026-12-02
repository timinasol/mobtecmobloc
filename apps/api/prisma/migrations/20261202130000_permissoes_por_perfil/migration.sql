-- Permissões editáveis por perfil (perfil ausente = padrão do sistema).
ALTER TABLE "tenants" ADD COLUMN "permissoes" JSONB NOT NULL DEFAULT '{}';
