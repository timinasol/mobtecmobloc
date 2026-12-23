<p align="center"><img src="packages/ui/assets/logo-mobloc.png" alt="Mobloc" width="360"></p>

# Mobloc — Locação de Motos Elétricas (SaaS)

Plataforma completa: **API**, **Painel de Gestão + site institucional** e **webapp do locatário** (`/app`, instalável no celular).

> Arquitetura, regras e convenções: [`CLAUDE.md`](./CLAUDE.md) · Ligar Traccar, Pagar.me e notificações: [`INTEGRACOES.md`](./INTEGRACOES.md)

## O que tem

| Parte | Stack | Destaques |
|---|---|---|
| **API** (`apps/api`) | Fastify 5, Prisma 6, PostgreSQL/PostGIS, BullMQ, Socket.IO | ~100 rotas no Swagger, multi-tenant, RBAC, KYC, pagamentos (Pagar.me), régua de cobrança com **bloqueio automático seguro**, contratos com assinatura eletrônica, vistorias por chassi, cercas virtuais, alertas, chat, relatórios, LGPD |
| **Painel + site + webapp** (`apps/admin`) | Next.js 15, Tailwind, TanStack Query, Leaflet | Dashboard com mapa em tempo real, frota, clientes/KYC, locações, reservas, vistorias (câmera), financeiro, rastreamento, cercas (desenho no mapa), alertas, atendimento (chat), manutenção, sinistros, planos, pontos, relatórios, configurações/usuários/templates/auditoria; landing pública com planos; **webapp do locatário em `/app`** (PWA): cadastro + selfie com prova de vida, Minha Moto (bateria + tempo da locação), estoque e reserva, PIX/cartão/loja, renovação, contrato com assinatura no dedo, check-in pelo QR da moto, suporte com fotos e localização, chat, vistorias, notificações do navegador, LGPD |

## Pré-requisitos
Node.js **22**, **pnpm 10** (`corepack enable`), Docker.

## Passo a passo

```bash
cp apps/api/.env.example apps/api/.env
cp apps/admin/.env.example apps/admin/.env.local
docker compose up -d                 # PostGIS e Redis (S3 opcional: --profile s3)
pnpm i
pnpm db:migrate
pnpm db:seed
pnpm dev                             # API → http://localhost:3333  (Swagger: /docs)
pnpm dev:admin                       # Painel, site e webapp → http://localhost:3000 (locatário: /app)
```

Por padrão Traccar, Pagar.me e notificações rodam **simulados** (mock) — tudo funciona sem chaves. Para ligar os reais, siga o [`INTEGRACOES.md`](./INTEGRACOES.md).

### Usuários de exemplo (senha `mobloc123`)
| Perfil | Login |
|---|---|
| ADMIN | `admin@mobloc.com.br` |
| FINANCEIRO / OPERACAO / ATENDIMENTO / VISTORIADOR | `financeiro@` · `operacao@` · `atendimento@` · `vistoriador@mobloc.com.br` |
| SUPER_ADMIN (SaaS) | `super@mobloc.com.br` |
| CLIENTE (webapp `/app`, KYC aprovado) | `cliente@mobloc.com.br` — empresa `mobloc` |

## Scripts
| Comando | O que faz |
|---|---|
| `pnpm dev` / `dev:admin` / `dev:all` | Desenvolvimento |
| `pnpm worker` | Worker dos jobs (produção usa processo separado) |
| `pnpm test` | Regras puras + unitários + integração (banco `mobloc_test`) |
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | Qualidade e build |
| `pnpm db:migrate` / `db:deploy` / `db:seed` / `db:studio` | Banco |

## Produção
```bash
cp apps/api/.env.example .env.prod   # NODE_ENV=production + chaves reais
POSTGRES_PASSWORD=... docker compose -f docker-compose.prod.yml up -d --build
```
Backups: `scripts/backup-postgres.sh` (agende diariamente). Métricas: `GET /metrics` com `METRICS_TOKEN`.
Webapp do locatário: mesmo domínio do painel, em `/app` (o cliente instala pelo navegador: “Adicionar à tela de início”).
