<p align="center"><img src="packages/ui/assets/logo-mobloc.png" alt="Mobloc" width="360"></p>

# Mobloc — Locação de Motos Elétricas (SaaS)

Monorepo da plataforma Mobloc: **API**, **Painel de Gestão** e **App do Cliente**.
Status: **Fase 1 concluída**: API base, schema núcleo, motos, locações, webhook de telemetria e `TrackerService`.

> Detalhes de arquitetura, regras de negócio e convenções: veja [`CLAUDE.md`](./CLAUDE.md).

## Pré-requisitos

- Node.js **22** (`.nvmrc`) e **pnpm 10** (`corepack enable`)
- Docker + Docker Compose

## Passo a passo

```bash
# 1. Variáveis de ambiente
cp apps/api/.env.example apps/api/.env

# 2. Infraestrutura: PostgreSQL 16 + PostGIS, Redis 7, MinIO
docker compose up -d

# 3. Dependências (gera o Prisma Client)
pnpm i

# 4. Banco
pnpm db:migrate
pnpm db:seed

# 5. API em modo desenvolvimento
pnpm dev
```

- API: http://localhost:3333
- **Swagger**: http://localhost:3333/docs
- Health: http://localhost:3333/health
- MinIO console: http://localhost:9001 (`mobloc` / `mobloc-secret`)

### Usuários de exemplo (seed)

| Perfil | Login | Senha |
|---|---|---|
| ADMIN | `admin@mobloc.com.br` | `mobloc123` |
| CLIENTE | `cliente@mobloc.com.br` (CPF `529.982.247-25`) | `mobloc123` |

No Swagger, faça `POST /api/v1/auth/login`, copie o `token` e clique em **Authorize**.

### Exemplo rápido (curl)

```bash
TOKEN=$(curl -s -X POST localhost:3333/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"login":"admin@mobloc.com.br","senha":"mobloc123"}' | jq -r .token)

curl -s localhost:3333/api/v1/motos -H "authorization: Bearer $TOKEN" | jq
```

Simulando uma posição do Traccar:

```bash
curl -s -X POST 'localhost:3333/api/v1/webhooks/tracker?token=troque-este-segredo-do-webhook' \
  -H 'content-type: application/json' \
  -d '{"device":{"id":1,"uniqueId":"860000000000001","status":"online"},
       "position":{"deviceId":1,"fixTime":"2026-12-01T12:00:00Z","latitude":-18.92,"longitude":-48.28,
                   "speed":0,"attributes":{"ignition":false,"batteryLevel":81}}}'
```

## Scripts

| Comando | O que faz |
|---|---|
| `pnpm dev` | API com hot reload (`tsx watch`) |
| `pnpm build` | Build de produção (`apps/api/dist`) |
| `pnpm test` | Testes (regras puras + unitários + integração com banco `mobloc_test`) |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript |
| `pnpm db:migrate` | `prisma migrate dev` |
| `pnpm db:deploy` | `prisma migrate deploy` (produção/CI) |
| `pnpm db:seed` | Dados de exemplo |
| `pnpm db:studio` | Prisma Studio |

> Os testes de integração precisam do Postgres do `docker compose` (o banco `mobloc_test` é criado por `docker/postgres/init.sql`). Para rodar só os unitários da API: `pnpm --filter @mobloc/api test:unit`.

## Estrutura

```
apps/api        Fastify + Prisma + PostGIS
apps/admin      Painel (Next.js): Fase 4
apps/mobile     App do cliente (Expo): Fase 5
packages/shared Tipos, schemas Zod e regras de negócio puras
packages/ui     Tokens de design e logos
packages/config tsconfig e ESLint compartilhados
```

## Rotas da Fase 1 (`/api/v1`)

| Método | Rota | Descrição |
|---|---|---|
| POST | `/auth/login` | Login (e-mail ou CPF) → JWT |
| POST | `/motos` | Cadastro por chassi (VIN) |
| GET | `/motos` | Lista com filtros e paginação |
| GET | `/motos/:id` · `/motos/chassi/:chassi` | Detalhe |
| PATCH | `/motos/:id` · `/motos/:id/status` | Atualização · status (máquina de estados) |
| GET | `/motos/:id/telemetria` | Telemetria ao vivo |
| POST | `/motos/:id/bloqueio` | Bloqueio/desbloqueio com trava de velocidade |
| POST | `/locacoes` | Abertura de locação (transacional) |
| GET | `/locacoes` · `/locacoes/:id` | Consulta (cliente vê só as próprias) |
| POST | `/locacoes/:id/renovar` | Renovação encadeada |
| POST | `/webhooks/tracker` | Posições/eventos do Traccar |
| GET | `/health` | API, banco e Redis |
