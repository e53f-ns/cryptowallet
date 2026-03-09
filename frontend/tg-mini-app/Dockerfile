# ---- Builder ----
FROM node:20-alpine AS builder

WORKDIR /app

# Copy root workspace files
COPY package.json package-lock.json* turbo.json ./
COPY apps/api/package.json apps/api/
COPY libs/prisma/package.json libs/prisma/
COPY frontend/tg-mini-app/package.json frontend/tg-mini-app/

# Install dependencies
RUN npm ci

# Copy frontend source
COPY frontend/tg-mini-app/ frontend/tg-mini-app/

# Build the frontend
RUN cd frontend/tg-mini-app && npm run build

# ---- Production ----
FROM nginx:alpine AS production

# Copy custom nginx config
COPY frontend/tg-mini-app/nginx.conf /etc/nginx/conf.d/default.conf

# Copy built assets from builder
COPY --from=builder /app/frontend/tg-mini-app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
