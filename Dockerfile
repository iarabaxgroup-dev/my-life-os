# syntax=docker/dockerfile:1.7
# MY LIFE OS — imagen multi-stage: deps → build → runner (Next.js standalone).
ARG NODE_VERSION=22

# TODO(#24): fijar la imagen de Node por digest (Dependabot docker).
FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
# pnpm en la versión exacta fijada en package.json (packageManager).
RUN npm install -g "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")" \
 && npm cache clean --force

FROM base AS deps
# prisma/ hace falta en la instalación: el postinstall ejecuta `prisma generate`.
COPY prisma ./prisma
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# Imagen de un solo uso para aplicar migraciones (`prisma migrate deploy`).
FROM deps AS migrate
ENV NODE_ENV=production
COPY scripts/ensure-app-role.mjs ./scripts/ensure-app-role.mjs
RUN addgroup -S -g 1001 app && adduser -S -u 1001 -G app app
USER app
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node scripts/ensure-app-role.mjs"]

FROM node:${NODE_VERSION}-alpine AS runner
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/app/data
# Usuario sin privilegios; datos de la app fuera de public/ (uploads, copias).
RUN addgroup -S -g 1001 app && adduser -S -u 1001 -G app app \
 && mkdir -p /app/data && chown app:app /app/data
COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/.next/worker ./worker
COPY --from=deps /app/node_modules/node-cron ./node_modules/node-cron
RUN printf 'require("./worker/index.js");\n' > /app/worker.js
# El código es de root y solo lectura para la app; solo data/ y la caché de Next son escribibles.
RUN mkdir -p .next/cache && chown app:app .next/cache
USER app
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -q --spider http://127.0.0.1:3000/ || exit 1
CMD ["node", "server.js"]
