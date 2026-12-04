# One image for the whole demo stack. Build context = repo root.
#   docker compose up --build        (see docker-compose.yml at the repo root)
FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /repo

# Install first (cached unless a manifest changes), then copy sources.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
COPY apps/signer/package.json apps/signer/
COPY apps/extension/package.json apps/extension/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
COPY packages/db/package.json packages/db/
RUN corepack pnpm install --frozen-lockfile

COPY . .
# The browser talks to the API (same-origin /api when deployed behind the prod proxy).
ARG PUBLIC_API_URL=http://localhost:3000
ARG VITE_BASE=/
RUN corepack pnpm --filter @halley/shared build \
 && corepack pnpm --filter @halley/db exec prisma generate \
 && corepack pnpm --filter @halley/api exec nest build \
 && VITE_API_MODE=http VITE_API_URL=$PUBLIC_API_URL corepack pnpm --filter @halley/web exec vite build \
 && VITE_API_URL=$PUBLIC_API_URL VITE_BASE=$VITE_BASE corepack pnpm --filter @halley/admin exec vite build

# ---- API (+ workers, + the admin:create CLI) ----
FROM build AS api
WORKDIR /repo/apps/api
ENV NODE_ENV=production
EXPOSE 3000
# Migrations and seed are idempotent, so every start brings the database up to date.
CMD ["sh", "-c", "cd /repo/packages/db && corepack pnpm exec prisma migrate deploy && corepack pnpm exec tsx prisma/seed.ts && cd /repo/apps/api && node dist/main.js"]

# ---- Isolated signer (real chains). Keys mounted at /secrets. ----
FROM build AS signer
WORKDIR /repo/apps/signer
ENV NODE_ENV=production
CMD ["corepack", "pnpm", "exec", "tsx", "src/main.ts"]

# ---- Wallet + console as static sites ----
FROM nginx:1.27-alpine AS sites
COPY infra/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /srv/web
COPY --from=build /repo/apps/admin/dist /srv/console
COPY --from=build /repo/public/docs /srv/docs
