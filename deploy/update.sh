#!/usr/bin/env bash
# Update the ERP and the BAJOGO website on the server. They share this code folder but run as two
# separate services with separate databases.
# Run as the app user from the app folder (on the live server, /var/www/bajogo-erp):
#   bash deploy/update.sh
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "Missing .env in $(pwd). Copy deploy/env.production.example and fill it in." >&2
  exit 1
fi

echo "Fetching the latest code..."
git pull --ff-only

echo "Installing packages..."
npm ci

echo "Building..."
npm run build

echo "Backing up the database before migrating..."
mkdir -p backups
set -a; . ./.env; set +a
PGPASSWORD="$DB_PASSWORD" pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -Fc "$DB_NAME" \
  > "backups/bajogo_erp_$(date +%Y%m%d_%H%M%S).dump"

echo "Applying ERP migrations..."
(cd backend && node dist/database/migrate.js)

if [ -f website/server/.env ]; then
  echo "Backing up the website database and applying its migrations..."
  (
    set -a; . website/server/.env; set +a
    PGPASSWORD="$DB_PASSWORD" pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -Fc "$DB_NAME" \
      > "backups/bajogo_website_$(date +%Y%m%d_%H%M%S).dump"
  )
  (cd website/server && node dist/database/migrate.js)
fi

echo "Restarting the services..."
sudo systemctl restart bajogo-erp-api
if [ -f website/server/.env ]; then sudo systemctl restart bajogo-website-api; fi

echo "Done."
