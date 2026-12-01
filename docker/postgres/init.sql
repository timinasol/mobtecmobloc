-- Banco separado para os testes de integração (pnpm test)
CREATE DATABASE mobloc_test;
\c mobloc_test
CREATE EXTENSION IF NOT EXISTS postgis;
\c mobloc
CREATE EXTENSION IF NOT EXISTS postgis;
