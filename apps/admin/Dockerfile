# syntax=docker/dockerfile:1
# Painel + site institucional (Next.js standalone).
# docker build -f apps/admin/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://apimobloc.mobtec.com.br -t mobloc-admin .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_TENANT_SLUG=mobloc
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_TENANT_SLUG=$NEXT_PUBLIC_TENANT_SLUG NEXT_TELEMETRY_DISABLED=1
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/admin/package.json apps/admin/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
COPY packages/config/package.json packages/config/
RUN pnpm install --frozen-lockfile --filter @mobloc/admin...
COPY packages packages
COPY apps/admin apps/admin
RUN pnpm --filter @mobloc/admin build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S mobloc && adduser -S mobloc -G mobloc
COPY --from=build --chown=mobloc:mobloc /repo/apps/admin/.next/standalone ./
COPY --from=build --chown=mobloc:mobloc /repo/apps/admin/.next/static ./apps/admin/.next/static
COPY --from=build --chown=mobloc:mobloc /repo/apps/admin/public ./apps/admin/public
USER mobloc
EXPOSE 3000
CMD ["node", "apps/admin/server.js"]
