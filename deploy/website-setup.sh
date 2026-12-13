#!/usr/bin/env bash
# First-time setup of the website server, after its database exists (deploy/postgres-setup-website.sql)
# and website/server/.env is filled in. Run as the app user (no sudo) from the app folder:
#   bash deploy/website-setup.sh you@example.com "Your Name"
# It builds the website server, creates its tables, copies the website content out of the ERP database
# (the ERP is only read), and creates your website admin login. The password is printed once.
set -euo pipefail

cd "$(dirname "$0")/.."
ADMIN_EMAIL="${1:-}"
ADMIN_NAME="${2:-Website admin}"

if [ -z "$ADMIN_EMAIL" ]; then
  echo "Give your email for the website admin: bash deploy/website-setup.sh you@example.com \"Your Name\"" >&2
  exit 1
fi
if [ ! -f website/server/.env ]; then
  echo "Missing website/server/.env. Copy website/server/.env.example and fill it in." >&2
  exit 1
fi

echo "Building the website server..."
npm run build -w website/server

echo "Creating the website's tables..."
(cd website/server && node dist/database/migrate.js)

echo "Copying website content from the ERP database (read only)..."
# Read the ERP's database settings in a subshell, so they reach only the import and never the website's own settings.
ERP_ENV="$(pwd)/.env"
erp() { (set -a; . "$ERP_ENV"; printenv "$1"); }
(cd website/server && ERP_DB_HOST="$(erp DB_HOST)" ERP_DB_PORT="$(erp DB_PORT)" ERP_DB_USER="$(erp DB_USER)" \
  ERP_DB_PASSWORD="$(erp DB_PASSWORD)" ERP_DB_NAME="$(erp DB_NAME)" node dist/scripts/importFromErp.js)

echo "Creating the website admin login..."
(cd website/server && node dist/scripts/createAdmin.js --email "$ADMIN_EMAIL" --name "$ADMIN_NAME")

echo "Done. Next: sudo systemctl enable --now bajogo-website-api"
