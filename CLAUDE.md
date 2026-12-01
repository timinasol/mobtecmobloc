# CLAUDE.md — Mobloc

Guia de referência para quem (humano ou IA) trabalha neste repositório. Leia antes de alterar código.

## 1. Produto

SaaS **multi-tenant** de locação de **motos elétricas sem placa** da Mobloc.

- O veículo é identificado pelo **chassi (VIN, 17 caracteres)**; **número do motor** e **IMEI do rastreador** são identificadores secundários.
- Todas as motos são rastreadas por um **Traccar** próprio já existente. Nós **consumimos** o rastreamento (telemetria, comandos de bloqueio, webhooks) — não o substituímos.
- Três partes: **API** (este backend), **Painel de Gestão Web** (uso interno: admin, financeiro, operação, atendimento, vistoria) e **App do Cliente** (Android/iOS, somente o locatário).

Identidade visual (`packages/ui`): `brand-navy #2B3A58`, `brand-blue #2E66A5` (primária), `brand-yellow #FCC917` (energia/bateria), `bg #F7F7F7`. Fonte Poppins (fallback Nunito).

## 2. Arquitetura do monorepo

```
mobloc/
├─ apps/
│  ├─ api/        Fastify + Prisma + PostgreSQL/PostGIS (Fase 1 ✅)
│  ├─ admin/      Next.js — placeholder (Fase 4)
│  └─ mobile/     Expo — placeholder (Fase 5)
├─ packages/
│  ├─ shared/     enums, schemas Zod, regras puras (VIN, máquina de estados, vencimento, trava de bloqueio)
│  ├─ ui/         tokens de design + logos
│  └─ config/     tsconfig base + ESLint
└─ docker-compose.yml  postgis 16-3.4, redis 7, minio
```

`pnpm workspaces` + `turborepo`. `@mobloc/shared` é TypeScript puro consumido direto pelo código-fonte (a API o empacota no build via `tsup`).

### Camadas da API (`apps/api/src`)

```
modules/<modulo>/routes.ts      → schema Zod (entrada/saída) + Swagger + guard de perfil
                 service.ts     → regras de negócio (sem Fastify, sem SQL)
                 repository.ts  → único lugar com Prisma / $queryRaw
                 mapper.ts      → entidade → DTO de resposta
integrations/<porta>/           → Ports & Adapters (TrackerService hoje; PaymentGateway, SignatureProvider, NotificationService depois)
plugins/                        → context (env, prisma, redis, tracker), auth (JWT/RBAC), error-handler, swagger
lib/                            → erros de domínio, prisma (escopo de tenant), paginação, contexto da requisição
config/env.ts                   → variáveis de ambiente validadas com Zod
```

Regras: **controllers/rotas finos**, **regras nos services**, **Prisma só nos repositories**. As regras puras (sem I/O) vão para `packages/shared` para serem reutilizadas por painel e app.

### Multi-tenant

- Toda tabela de negócio tem `tenantId`; o tenant vem do **JWT** (`req.user.tenantId`).
- `requestContext(req)` entrega `db = forTenant(prisma, tenantId)`, uma extensão do Prisma que **injeta `tenantId` em todo where** (find/count/update/delete) e **rejeita `create` com tenant diferente** (`TenantIsolationError`). Os repositories também passam `tenantId` explicitamente (defesa em profundidade).
- Exceções que usam o cliente raiz: **login** (o tenant ainda não é conhecido) e **webhook do rastreador** (localiza a moto pelo IMEI e deriva o tenant dela).
- Unicidade: `chassi` e `numeroMotor` são únicos **por tenant**; `imeiRastreador` é **único global** (o webhook depende disso).

## 3. Stack

Node 22 · TypeScript 5.9 estrito · Fastify 5 · `fastify-type-provider-zod` · Zod 3 · Prisma 6 · PostgreSQL 16 + PostGIS 3.4 · Redis 7 (ioredis; BullMQ a partir da Fase 2) · MinIO/S3 (Fase 3) · Vitest 3 · pino.

## 4. Regras de negócio

1. **Identidade do veículo** — VIN com 17 caracteres alfanuméricos **sem I, O, Q** (`validarVin` em `shared/vin.ts`; também `CHECK` no banco). Normalizado em maiúsculas, sem espaços/hífens. Dígito verificador norte-americano **não** é exigido (motos importadas não seguem). Uma moto só pode ser locada com **rastreador vinculado e online nas últimas `rastreadorOnlineHoras`** (config do tenant, padrão 24 h).
2. **Status da moto** — `DISPONIVEL, RESERVADA, LOCADA, MANUTENCAO, BLOQUEADA, SINISTRADA, INATIVA`. Transições **somente** pela tabela `TRANSICOES_MOTO` (`shared/moto-state-machine.ts`). Ex.: `MANUTENCAO → LOCADA` é proibido. Erro → 422 `TRANSICAO_STATUS_INVALIDA`.
3. **Planos** — diário, semanal, quinzenal, mensal, personalizado; valor, caução, franquia de km opcional. Valores sempre em **centavos (Int)**.
4. **Fluxo de locação** — KYC aprovado → moto/plano → pagamento (ou reserva) → contrato assinado → vistoria de entrega → `ATIVA` → renovações → vistoria de devolução → encerramento/acerto.
   - **Abertura** (`POST /locacoes`, em **uma transação**): valida cliente ativo, plano ativo, moto `DISPONIVEL` com rastreador online; moto → `RESERVADA` com **lock otimista** (`updateMany where status=DISPONIVEL`) — aberturas concorrentes da mesma moto: só uma vence; cria locação `PENDENTE_ASSINATURA` com `dataFim = dataInicio + duracaoDias × 24 h`; cria 1º pagamento `PENDENTE` = valor + caução, vencendo na data de início; grava `AuditLog`.
   - **Renovação**: só de locação `ATIVA`/`VENCIDA`, uma por origem; nova locação encadeada (`locacaoOrigemId`) começando no **vencimento da anterior** (ou agora, se já venceu), caução 0 (já retida), status `PENDENTE_ASSINATURA` (aditivo) e novo pagamento.
5. **Reserva** — após pagamento a moto fica `RESERVADA` por `reservaHoras` (padrão 24 h) e expira por job *(Fase 2/3)*.
6. **⚠️ Bloqueio por inadimplência**
   - Vencimento sem pagamento → notificação imediata + tolerância de `toleranciaHoras` (padrão 24 h).
   - Após a tolerância → **bloqueio automático** via `TrackerService.sendBlockCommand(imei, true)`, **somente se ignição desligada OU velocidade < `BLOCK_MAX_SPEED_KMH` (5 km/h)** — regra única em `avaliarSegurancaBloqueio` (`shared/bloqueio.ts`). Sem telemetria ⇒ **não bloqueia**.
   - Em movimento → não envia; registra `ComandoRastreador` **AGENDADO**, alerta a central e tenta de novo depois *(job na Fase 2)*.
   - Pagamento confirmado (webhook do gateway) → **desbloqueio automático** *(Fase 2)*. Desbloqueio nunca tem trava.
   - **Todo** bloqueio/desbloqueio (inclusive negado ou com falha) gera `ComandoRastreador` (autor, motivo, status `ENVIADO|CONFIRMADO|FALHOU|AGENDADO`, resposta do provedor) e `AuditLog`.
   - Fase 1 já implementa o **bloqueio manual** com essa trava: `POST /motos/:id/bloqueio` (motivo obrigatório; 409 `BLOQUEIO_INSEGURO` se em movimento). Ao bloquear, moto vai a `BLOQUEADA`; ao desbloquear volta a `LOCADA` (se houver locação vigente) ou `DISPONIVEL`.
7. **⚠️ Vistoria por chassi** — toda entrega e devolução exige vistoria vinculada ao chassi: `chassiConferido` (lido fisicamente na moto) **deve bater com `Moto.chassi`**; checklist padrão (pneus, freios, faróis, retrovisores, carenagem, bateria %, carregador, chave, acessórios); fotos obrigatórias (frente, traseira, laterais, painel e **foto do chassi gravado**); hodômetro; assinatura do cliente. Uma vistoria por tipo por locação (`@@unique([locacaoId, tipo])`). A devolução compara com a entrega e gera **avarias** cobráveis. *(Modelo pronto; endpoints na Fase 3.)*
8. **⚠️ Cercas virtuais (geofences)** — polígonos PostGIS por tenant (área permitida, pátios, áreas proibidas). Saída/entrada gera alerta no painel, notificação ao cliente e, se configurado, **bloqueio progressivo** (sempre respeitando a trava de velocidade). Consulta via `ST_Covers` com índice GIST. O gancho `onGeofenceCheck()` já é chamado a cada posição no webhook *(Fase 6)*.
9. **Bateria** — vem da telemetria (`batteryLevel` % ou tensão convertida pela curva da bateria em `shared/telemetria.ts`). Abaixo de `bateriaMinima` (padrão 20%) → gancho `onBateriaBaixa()` *(alertas na Fase 6)*.
10. **Contrato** — template versionado, PDF imutável no S3, assinatura com evidências (SHA-256, IP, geolocalização, data/hora, dispositivo, selfie opcional) *(Fase 3)*.
11. **Auditoria** — ações sensíveis (bloqueio, valores, cancelamentos, estornos, cadastros) → `AuditLog` via `registrarAuditoria()`, de preferência **na mesma transação** da alteração.
12. **LGPD** — dados sensíveis criptografados, consentimento registrado, exportação/anonimização *(Fase 7)*.

O app do cliente **não** expõe bloqueio nem rastreamento em tempo real (só status e bateria).

## 5. Padrões de código

- TypeScript `strict` + `noUncheckedIndexedAccess`; **sem `any`** (ESLint bloqueia). Imports absolutos `@/` na API; `import type` para tipos.
- **Domínio em português** (Moto, Locacao, Vistoria, `abrir`, `renovar`), **técnico em inglês** (service, repository, controller).
- Toda rota com **schema Zod de entrada e saída** e tags/summary no Swagger. Schemas reutilizáveis vivem em `packages/shared/src/schemas`.
- Erros: lance classes de `lib/errors.ts` (`NotFoundError`, `ConflictError`, `BusinessRuleError`…) com `code` estável em MAIÚSCULAS. Resposta sempre `{ error: { code, message, details } }` com o HTTP correto (400 validação, 401, 403, 404, 409 conflito/estado, 422 regra de negócio, 502 provedor externo).
- Prisma: IDs `cuid()`, `createdAt/updatedAt`, `deletedAt` (soft delete) nas entidades principais, dinheiro em centavos, datas UTC, enums MAIÚSCULOS, tabelas snake_case (`@@map`). Colunas PostGIS são `Unsupported(...)` e só são lidas/escritas por `$queryRaw` dentro de repositories.
- Enums do Prisma e de `shared/enums.ts` **devem ser idênticos** — altere os dois juntos.
- Testes (Vitest): regras puras em `packages/shared/test`; unitários da API em `apps/api/test/unit`; integração (rotas + banco real) em `apps/api/test/integration` usando `app.inject` e `MockTrackerService`.
- **Nunca invente endpoints do Traccar**: pontos não confirmados ficam marcados `// TODO(tracker):`.

## 6. Como rodar

```bash
cp apps/api/.env.example apps/api/.env
docker compose up -d          # postgis, redis, minio (cria também o banco mobloc_test)
pnpm i
pnpm db:migrate               # aplica migrations (dev)
pnpm db:seed                  # 1 tenant, admin, cliente, 2 planos, 3 motos
pnpm dev                      # http://localhost:3333 • Swagger em /docs
pnpm test                     # shared + api (integração usa mobloc_test)
pnpm lint && pnpm typecheck
```

Usuários do seed: `admin@mobloc.com.br` / `mobloc123` (ADMIN) e `cliente@mobloc.com.br` / `mobloc123` (CLIENTE).

## 7. Variáveis de ambiente (`apps/api/.env`)

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` / `HOST` | `3333` / `0.0.0.0` | Servidor |
| `DATABASE_URL` | — | Postgres com PostGIS |
| `DATABASE_URL_TEST` | `…/mobloc_test` | Banco dos testes de integração |
| `REDIS_URL` | `redis://localhost:6379` | Redis |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | — / `12h` | Autenticação |
| `CORS_ORIGIN` | `*` | Origens separadas por vírgula |
| `TRACKER_PROVIDER` | `mock` | `traccar` ou `mock` |
| `TRACCAR_BASE_URL` | — | URL da instância Traccar |
| `TRACCAR_TOKEN` ou `TRACCAR_USER`/`TRACCAR_PASSWORD` | — | Autenticação no Traccar (Bearer ou Basic) |
| `TRACKER_WEBHOOK_SECRET` | — | Segredo do webhook (`x-tracker-secret` ou `?token=`) |
| `TRACKER_TIMEOUT_MS` / `TRACKER_RETRIES` | `8000` / `2` | Resiliência HTTP |
| `BLOCK_MAX_SPEED_KMH` | `5` | Trava de segurança do bloqueio |
| `S3_*` | MinIO local | Arquivos (Fase 3) |

Configurações por tenant (`Tenant.configuracoes`): `toleranciaHoras`, `reservaHoras`, `bateriaMinima`, `rastreadorOnlineHoras`.

## 8. Integração com o Traccar

- Porta `TrackerService` (`integrations/tracker/tracker.service.ts`): `getVehicleTelemetry`, `sendBlockCommand`, `resolveDeviceId`, `normalizeWebhookPayload`.
- `TraccarTrackerService`: `fetch` com timeout, retry exponencial (5xx/429/rede), circuit breaker (5 falhas → 30 s), cache `imei → deviceId` (6 h), conversão nós → km/h e volts → %.
- `MockTrackerService`: posições estáveis em Uberlândia-MG e bateria variando; nos testes, `setTelemetry`/`setOffline` simulam cenários.
- Factory `createTrackerService(env)` registrada como `app.tracker`.
- Webhook `POST /api/v1/webhooks/tracker`: valida segredo (comparação em tempo constante), normaliza, localiza moto por IMEI (fallback `trackerDeviceId`), grava `LogRastreamento` **idempotente** (`ON CONFLICT (imei, fixTime) DO NOTHING`), atualiza o último estado **só se a posição for mais nova** e chama os ganchos `onBateriaBaixa`/`onGeofenceCheck`.
- No `traccar.xml`:
  ```xml
  <entry key='forward.enable'>true</entry>
  <entry key='forward.json'>true</entry>
  <entry key='forward.url'>https://API/api/v1/webhooks/tracker?token=SEGREDO</entry>
  <entry key='event.forward.url'>https://API/api/v1/webhooks/tracker?token=SEGREDO</entry>
  ```

## 9. Convenção de commits

[Conventional Commits](https://www.conventionalcommits.org/pt-br/): `feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:` — com escopo quando útil (`feat(api): …`, `feat(shared): …`). Commits pequenos e atômicos.

## 10. Pontos de extensão pendentes

### `TODO(tracker)` — confirmar com a nossa instância Traccar
| Arquivo | O que confirmar |
|---|---|
| `integrations/tracker/traccar.payload.ts` (cabeçalho) | Formato exato enviado por `forward.json` / `event.forward.url` na versão da instância |
| `integrations/tracker/traccar.payload.ts` (`extrairBateria`) | Qual atributo traz a bateria de tração: `batteryLevel` (%), `battery` ou `power` (V) — e a curva correta por modelo |
| `integrations/tracker/traccar.tracker.service.ts` (`authHeader`) | Autenticação: token Bearer (Traccar 5.x) ou Basic |
| `integrations/tracker/traccar.tracker.service.ts` (`findDevice`) | `GET /api/devices?uniqueId={imei}` |
| `integrations/tracker/traccar.tracker.service.ts` (`getVehicleTelemetry`) | `GET /api/positions?deviceId={id}` devolve a última posição |
| `integrations/tracker/traccar.tracker.service.ts` (`sendBlockCommand`) | `POST /api/commands/send` com `engineStop`/`engineResume` ou comando `custom` do protocolo |
| `integrations/tracker/traccar.tracker.service.ts` (`sendBlockCommand`) | Se a resposta 202 (enfileirado/offline) deve virar `AGENDADO` |

### Próximas fases
- **Fase 2**: RBAC completo, `ClienteProfile` + KYC (checado na abertura de locação), planos CRUD, `PaymentGateway`, régua de cobrança e jobs BullMQ (inadimplência, bloqueio automático, reprocessar comandos `AGENDADO`, expiração de reservas), desbloqueio por webhook de pagamento, webhook do tracker via fila.
- **Fase 3**: contratos (template, PDF, assinatura), vistorias com upload S3, reservas.
- **Fase 4–7**: painel admin, app Expo, geofences/alertas/manutenção/sinistros/chat/relatórios, hardening.
