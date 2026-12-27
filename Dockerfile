FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./

FROM base AS deps
RUN npm ci --ignore-scripts

FROM deps AS build
COPY . .
RUN ./node_modules/.bin/prisma generate && npm run build

FROM base AS production-deps
RUN npm ci --omit=dev --ignore-scripts
COPY prisma/schema.prisma ./prisma/schema.prisma
# Fetch the native engines during build, including the CLI's migration engine.
RUN ./node_modules/.bin/prisma generate && ./node_modules/.bin/prisma version
COPY prisma/migrations ./prisma/migrations

FROM base AS runner
ENV NODE_ENV=production
ENV npm_config_offline=true
ENV HOST=0.0.0.0
ENV PORT=3000
ENV DATABASE_URL=file:/data/koi.db
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=production-deps /app/prisma ./prisma
COPY --from=build /app/scripts/start-production.mjs /app/scripts/koa-*-bridge.ts ./scripts/
COPY --from=build /app/server ./server
RUN mkdir -p /data/attachments \
  && chown node:node /app /data /data/attachments
USER node
# Check the shipped dependencies as the runtime user without touching the data volume.
RUN --network=none --mount=type=tmpfs,target=/tmp \
  export DATABASE_URL=file:/tmp/koi-build.db npm_config_cache=/tmp/npm \
  && npm run db:migrate:deploy \
  && node node_modules/tsx/dist/cli.mjs -e 'import { PrismaClient } from "@prisma/client"; new PrismaClient()'
EXPOSE 3000
VOLUME ["/data"]
CMD ["sh", "-c", "npm run db:migrate:deploy && npm run start"]
