# syntax=docker/dockerfile:1
# Imagem da API Mobloc (também usada pelo worker de jobs: `node dist/worker.js`).
# Build a partir da RAIZ do monorepo:  docker build -f apps/api/Dockerfile -t mobloc-api .
FROM node:22-alpine AS base
RUN corepack enable && apk add --no-cache openssl
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/config/package.json packages/config/
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
RUN pnpm install --frozen-lockfile --filter @mobloc/api...

FROM deps AS build
COPY packages packages
COPY apps/api apps/api
RUN pnpm --filter @mobloc/api exec prisma generate \
 && pnpm --filter @mobloc/api build \
 && pnpm --filter @mobloc/api deploy --prod --legacy /out \
 && cp -r apps/api/dist /out/dist && cp -r apps/api/prisma /out/prisma && cp apps/api/prisma.config.ts /out/ \
 && cd /out && npx prisma generate

FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl && addgroup -S mobloc && adduser -S mobloc -G mobloc
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=mobloc:mobloc /out ./
# Arquivos do STORAGE_PROVIDER=local (montar um volume aqui).
RUN mkdir -p /data/storage && chown -R mobloc:mobloc /data
USER mobloc
EXPOSE 3333
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3333/health || exit 1
# Migrations: rode `npx prisma migrate deploy` como etapa de release (ver docker-compose.prod.yml).
CMD ["node", "dist/server.js"]
