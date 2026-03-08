# ---- Builder ----
FROM node:20-alpine AS builder

WORKDIR /app

# Copy root workspace files
COPY package.json package-lock.json* turbo.json ./
COPY apps/api/package.json apps/api/
COPY libs/prisma/package.json libs/prisma/
COPY frontend/tg-mini-app/package.json frontend/tg-mini-app/

# Install all dependencies (needed for build)
RUN npm ci

# Copy source code
COPY apps/api/ apps/api/
COPY libs/prisma/ libs/prisma/

# Generate Prisma client
RUN cd libs/prisma && npx prisma generate

# Build the API
RUN cd apps/api && npm run build

# ---- Production ----
FROM node:20-alpine AS production

RUN apk add --no-cache curl

WORKDIR /app

COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY libs/prisma/package.json libs/prisma/
COPY frontend/tg-mini-app/package.json frontend/tg-mini-app/

RUN npm ci --omit=dev

# Copy Prisma schema and generate client
COPY libs/prisma/ libs/prisma/
RUN cd libs/prisma && npx prisma generate

# Copy built API
COPY --from=builder /app/apps/api/dist apps/api/dist

ENV NODE_ENV=production
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

CMD ["node", "apps/api/dist/main"]
