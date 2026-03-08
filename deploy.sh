#!/usr/bin/env bash
set -euo pipefail

echo "=== CryptoWallet Production Deploy ==="
echo "Started at: $(date)"

# Navigate to project root
cd "$(dirname "$0")"

# 1. Pull latest changes
echo ""
echo ">> Pulling latest code..."
git pull origin master

# 2. Build Docker images
echo ""
echo ">> Building Docker images..."
docker compose -f docker-compose.prod.yml build

# 3. Run database migrations
echo ""
echo ">> Running database migrations..."
docker compose -f docker-compose.prod.yml up -d postgres
sleep 5  # Wait for postgres to be ready
docker compose -f docker-compose.prod.yml run --rm backend \
  sh -c "cd libs/prisma && npx prisma migrate deploy"

# 4. Start all services
echo ""
echo ">> Starting all services..."
docker compose -f docker-compose.prod.yml up -d

# 5. Show status
echo ""
echo ">> Service status:"
docker compose -f docker-compose.prod.yml ps

echo ""
echo "=== Deploy completed at: $(date) ==="
