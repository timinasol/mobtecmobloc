// Carregado antes de cada arquivo de teste: aponta para o banco de teste.
import 'dotenv/config';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgresql://mobloc:mobloc@localhost:5432/mobloc_test?schema=public';
process.env.TRACKER_PROVIDER = 'mock';
process.env.TRACKER_WEBHOOK_SECRET ??= 'segredo-de-teste-do-webhook';
process.env.JWT_SECRET ??= 'segredo-jwt-de-teste-com-tamanho-suficiente';
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.LOG_LEVEL = 'silent';
