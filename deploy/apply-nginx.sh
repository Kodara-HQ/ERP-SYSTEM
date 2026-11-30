#!/usr/bin/env bash
# Install BAJOGO's Nginx settings from deploy/nginx/production and reload Nginx.
# Run on the server with: sudo bash /var/www/bajogo-erp/deploy/apply-nginx.sh
# The current files are backed up first. If the new settings fail Nginx's check, the backup is put back
# and nothing changes for visitors.
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)/nginx/production"
STAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP="/etc/nginx/bajogo-backup-$STAMP"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this with sudo." >&2
  exit 1
fi

declare -A TARGETS=(
  ["$SRC/bajogo-erp"]=/etc/nginx/sites-available/bajogo-erp
  ["$SRC/bajogo-website"]=/etc/nginx/sites-available/bajogo-website
  ["$SRC/bajogo-security-erp.conf"]=/etc/nginx/snippets/bajogo-security-erp.conf
  ["$SRC/bajogo-security-website.conf"]=/etc/nginx/snippets/bajogo-security-website.conf
  ["$SRC/bajogo-performance.conf"]=/etc/nginx/conf.d/bajogo-performance.conf
  ["$SRC/bajogo-cloudflare-only.conf"]=/etc/nginx/snippets/bajogo-cloudflare-only.conf
)

mkdir -p "$BACKUP"
for target in "${TARGETS[@]}"; do
  if [ -f "$target" ]; then cp -a "$target" "$BACKUP/"; fi
done
echo "Backed up the current settings to $BACKUP"

for source in "${!TARGETS[@]}"; do
  install -m 644 "$source" "${TARGETS[$source]}"
done

if nginx -t; then
  systemctl reload nginx
  echo "Nginx settings applied and reloaded."
else
  echo "The new settings failed Nginx's check. Putting the previous ones back." >&2
  for target in "${TARGETS[@]}"; do
    name="$(basename "$target")"
    if [ -f "$BACKUP/$name" ]; then cp -a "$BACKUP/$name" "$target"; else rm -f "$target"; fi
  done
  nginx -t && echo "Previous settings restored; nothing changed." >&2
  exit 1
fi
