# syntax=docker/dockerfile:1
#
# Opryn production image (docs/TRD.MD §8).
# One image runs both processes:
#   opryn-api    -> node dist/server.js
#   opryn-worker -> node dist/workers/index.js
#
# Build: docker build -t opryn:prod .

# ---- deps: every dependency, installed from the lockfile only ----
FROM node:22-alpine AS deps
WORKDIR /app
# Prisma needs OpenSSL on Alpine.
RUN apk add --no-cache openssl
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# ---- build: Prisma Client, TypeScript output, production-only modules ----
FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate \
  && npm run build \
  && npm prune --omit=dev

# ---- runner: no source files, no dev dependencies, non-root user ----
FROM node:22-alpine AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    NODE_OPTIONS="--max-old-space-size=192"
WORKDIR /app
RUN apk add --no-cache openssl
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/package.json ./package.json
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
