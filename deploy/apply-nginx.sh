#!/usr/bin/env bash
# Install the Nginx settings from deploy/nginx/production and reload Nginx:
#   the website on bajogoenterprise.com (www redirects there), served by the website server on port 4200;
#   the ERP on its own domain, served by the ERP API on port 4100.
#
# Run on the server with the ERP's domain:
#   sudo bash /var/www/bajogo-erp/deploy/apply-nginx.sh erp.yourdomain.com
#
# The ERP domain's DNS must already point at this server. If it has no certificate yet, one is requested
# from Let's Encrypt first. The current files are backed up; if the new settings fail Nginx's check, the
# backup is put back and nothing changes for visitors.
set -euo pipefail

ERP_DOMAIN="${1:-}"
SRC="$(cd "$(dirname "$0")" && pwd)/nginx/production"
STAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP="/etc/nginx/bajogo-backup-$STAMP"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this with sudo." >&2
  exit 1
fi
if ! [[ "$ERP_DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$ ]]; then
  echo "Give the ERP's domain, for example: sudo bash $0 erp.yourdomain.com" >&2
  exit 1
fi
if [ "$ERP_DOMAIN" = "bajogoenterprise.com" ] || [ "$ERP_DOMAIN" = "www.bajogoenterprise.com" ]; then
  echo "bajogoenterprise.com is the website's address. Give the ERP a different domain." >&2
  exit 1
fi

# The website must be running before bajogoenterprise.com is pointed at it.
if ! curl -fsS --max-time 5 http://127.0.0.1:4200/api/v1/health >/dev/null; then
  echo "The website server is not answering on port 4200. Start it first: sudo systemctl enable --now bajogo-website-api" >&2
  exit 1
fi

sed "s/ERP_DOMAIN/$ERP_DOMAIN/g" "$SRC/bajogo-erp" > "$WORK/bajogo-erp"

# A certificate for the ERP domain, if it has none yet.
if [ ! -f "/etc/letsencrypt/live/$ERP_DOMAIN/fullchain.pem" ]; then
  echo "Requesting a certificate for $ERP_DOMAIN..."
  mkdir -p /var/www/letsencrypt
  # Serve only the challenge for the new domain while the certificate is issued.
  cat > /etc/nginx/sites-available/bajogo-erp-cert <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $ERP_DOMAIN;
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/letsencrypt;
        default_type "text/plain";
        try_files \$uri =404;
    }
}
CONF
  ln -sf /etc/nginx/sites-available/bajogo-erp-cert /etc/nginx/sites-enabled/bajogo-erp-cert
  nginx -t && systemctl reload nginx
  if ! certbot certonly --webroot -w /var/www/letsencrypt -d "$ERP_DOMAIN" --non-interactive --keep-until-expiring; then
    rm -f /etc/nginx/sites-enabled/bajogo-erp-cert /etc/nginx/sites-available/bajogo-erp-cert
    systemctl reload nginx
    echo "The certificate could not be issued. Check that $ERP_DOMAIN points at this server (on Cloudflare, set it to 'DNS only' until this succeeds), then run this again." >&2
    exit 1
  fi
  rm -f /etc/nginx/sites-enabled/bajogo-erp-cert /etc/nginx/sites-available/bajogo-erp-cert
fi

declare -A TARGETS=(
  ["$WORK/bajogo-erp"]=/etc/nginx/sites-available/bajogo-erp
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
ln -sf /etc/nginx/sites-available/bajogo-erp /etc/nginx/sites-enabled/bajogo-erp
ln -sf /etc/nginx/sites-available/bajogo-website /etc/nginx/sites-enabled/bajogo-website

if nginx -t; then
  systemctl reload nginx
  echo "Done. Website: https://bajogoenterprise.com   ERP: https://$ERP_DOMAIN"
else
  echo "The new settings failed Nginx's check. Putting the previous ones back." >&2
  for target in "${TARGETS[@]}"; do
    name="$(basename "$target")"
    if [ -f "$BACKUP/$name" ]; then cp -a "$BACKUP/$name" "$target"; else rm -f "$target"; fi
  done
  nginx -t && systemctl reload nginx && echo "Previous settings restored; nothing changed." >&2
  exit 1
fi
