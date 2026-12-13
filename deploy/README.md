# Deploying BAJOGO ERP on an Ubuntu server

This guide puts BAJOGO ERP on a server that already runs other applications. Each application keeps:

- its own **subdomain**, for example `erp.example.com`,
- its own **internal port**, reachable only from the server itself,
- its own **PostgreSQL role and database**,
- its own **Nginx site file** and **systemd service**.

Nginx is the only thing that listens on the public IP (ports 80 and 443). It reads the domain in each request and hands it to the right application.

```
                    ┌──────────── Ubuntu server (public IP) ────────────┐
 erp.example.com ─┐ │  Nginx :443 ─┬─ erp.example.com → BAJOGO web files │
 app2.example.com ┼─┼──────────────┤                   + /api → :4100   │
 app3.example.com ┘ │              ├─ app2.example.com → :3000           │
                    │              └─ app3.example.com → :8080           │
                    │  PostgreSQL :5432 (localhost only)                  │
                    │    bajogo_erp (bajogo_app) · app2_db (app2) · …     │
                    └─────────────────────────────────────────────────────┘
```

Replace `erp.example.com` with your subdomain and `4100` with a free port throughout.

### The website is a separate application

The company website (`website/` and its server in `website/server/`) shares the server but nothing else: its own process, port, database, sign-in and domain. Neither links to the other.

```
 example.com ─────┐   Nginx ─┬─ example.com     → website/dist  + /api → website server :4200 → bajogo_website
 www.example.com ─┘          │    (www redirects to the bare domain)
 erp.example.com ────────────┴─ erp.example.com → frontend/dist + /api → ERP API :4100        → bajogo_erp
```

Website content, enquiries and job applications are managed in the website's own admin at `https://example.com/admin`.
For the one-time move of the live BAJOGO server to this layout, see [Separating the website from the ERP](#separating-the-website-from-the-erp-live-server).

## 1. DNS

At your domain registrar, add **A records** pointing to the server's public IP:

| Name | Purpose |
| --- | --- |
| `erp` | The ERP |
| `@` (the bare domain) | The website (redirects to `www`) |
| `www` | The website |

Wait until `ping erp.example.com` and `ping www.example.com` answer with that IP.

## 2. Check what is already on the server

```bash
sudo ss -ltnp
```

This lists the ports in use. Choose a port for the BAJOGO API that is not in the list (the files here use `4100`). Also note whether Nginx is already installed. If another web server (Apache, Caddy) owns ports 80/443, add BAJOGO to that one instead, or ask before switching.

## 3. Install Node.js 22, Nginx and Certbot

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx certbot python3-certbot-nginx git postgresql-client
node -v
```

## 4. Database

Make sure PostgreSQL only listens locally. In `/etc/postgresql/<version>/main/postgresql.conf`, `listen_addresses` should be `'localhost'`. Then create BAJOGO's own role and database. Edit the password in the file first:

```bash
sudo -u postgres psql -f deploy/postgres-setup.sql
```

If PostgreSQL is on a different machine, set `DB_HOST` to that machine and allow only this server's IP in its `pg_hba.conf`.

## 5. Get the code

```bash
sudo adduser --system --group --home /srv/bajogo-erp bajogo
sudo -u bajogo git clone https://github.com/Kodara-HQ/ERP-SYSTEM.git /srv/bajogo-erp
```

The repository is private, so the server needs access: a GitHub deploy key for the `bajogo` user is the cleanest way.

## 6. Settings

```bash
sudo -u bajogo cp /srv/bajogo-erp/deploy/env.production.example /srv/bajogo-erp/.env
sudo -u bajogo nano /srv/bajogo-erp/.env
sudo chmod 600 /srv/bajogo-erp/.env
```

Fill in the database password, the domain in `CLIENT_ORIGIN`, the port, and a new `JWT_ACCESS_SECRET`. Set `ERP_PUBLIC_URL` to the ERP address and `WEBSITE_PUBLIC_URL` to the website address (`https://www.example.com`); the website's Staff Login link, sitemap and robots.txt use them.

## 7. Build, migrate, seed

```bash
cd /srv/bajogo-erp
sudo -u bajogo npm ci
sudo -u bajogo npm run build
cd backend
sudo -u bajogo node dist/database/migrate.js
sudo -u bajogo node dist/database/seed.js
```

The seed prints the first administrator's temporary password and saves it in `backend/.credentials/`. Run it **once only**.

`npm run build` builds the API, the ERP (`frontend/dist`) and the website (`website/dist`). Migrating also loads the website's opening pages and photographs from `backend/assets/website/`; running it again later never overwrites content staff have edited.

## 8. Start the API as a service

```bash
sudo cp /srv/bajogo-erp/deploy/systemd/bajogo-erp-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now bajogo-erp-api
curl http://127.0.0.1:4100/api/v1/health
```

The last line should print `"status":"ok"`. Logs: `journalctl -u bajogo-erp-api -f`.

## 9. Nginx site and HTTPS

```bash
sudo cp /srv/bajogo-erp/deploy/nginx/bajogo-erp.conf /etc/nginx/sites-available/bajogo-erp
sudo nano /etc/nginx/sites-available/bajogo-erp      # set server_name and port
sudo ln -s /etc/nginx/sites-available/bajogo-erp /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d erp.example.com
```

`nginx -t` checks every site file, including your other apps, before reloading, so a mistake won't take them down. Certbot adds HTTPS and renews it automatically.

### The website

Set up its database, settings and service as in [Separating the website from the ERP](#separating-the-website-from-the-erp-live-server) (for a new site, run `npm run seed -w website/server` instead of the import), then:

```bash
sudo cp /srv/bajogo-erp/deploy/nginx/bajogo-website.conf /etc/nginx/sites-available/bajogo-website
sudo nano /etc/nginx/sites-available/bajogo-website  # set the domain
sudo ln -s /etc/nginx/sites-available/bajogo-website /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d example.com -d www.example.com
```

Then sign in at `https://example.com/admin`, open **Settings**, and enter the company telephone, email, address and social links.

## 10. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Only SSH, 80 and 443 are open. The API port and PostgreSQL stay private. Check that your other apps don't need a port opened directly before enabling this.

## 11. Backups

```bash
chmod +x /srv/bajogo-erp/deploy/*.sh
sudo -u bajogo crontab -e
```

Add:

```
30 2 * * * /srv/bajogo-erp/deploy/backup.sh >> /srv/bajogo-erp/backups/backup.log 2>&1
```

Copy the `backups` folder off the server regularly, and test a restore once:

```bash
pg_restore -h 127.0.0.1 -U bajogo_app -d bajogo_erp_restore_test --create backups/<file>.dump
```

## Updating later

Let the `bajogo` user restart its own service without a password:

```bash
echo 'bajogo ALL=NOPASSWD: /usr/bin/systemctl restart bajogo-erp-api' | sudo tee /etc/sudoers.d/bajogo-erp
```

Then each update is:

```bash
sudo -u bajogo bash /srv/bajogo-erp/deploy/update.sh
```

It pulls, builds, backs up the database, migrates, and restarts the API. The rebuilt ERP and website files are served by Nginx at once; no Nginx reload is needed.

## Separating the website from the ERP (live server)

A one-time move on the live server (`/var/www/bajogo-erp`): the BAJOGO website keeps **bajogoenterprise.com** with its own server and database, and the ERP moves to its own domain. Do the steps in order; the website stays up throughout, and the ERP is unreachable only between step 6 and staff using the new address.

1. **Get the ERP's domain** and point its DNS (an A record) at the server. On Cloudflare, leave it as "DNS only" until step 6 has issued its certificate.
2. **Update the code and build everything** (as the app user):
   ```bash
   cd /var/www/bajogo-erp && git pull --ff-only && npm ci && npm run build
   ```
3. **Create the website's database and role** (choose a new strong password):
   ```bash
   sudo -u postgres psql -v pw='the-new-password' -f deploy/postgres-setup-website.sql
   ```
4. **Fill in the website's settings**: copy `website/server/.env.example` to `website/server/.env` and set `DB_PASSWORD` (from step 3), `JWT_SECRET` (`openssl rand -base64 48`), `DB_PORT` (the same port as in the ERP's `.env`), and the SMTP lines and `ENQUIRY_NOTIFY_EMAIL` (the same mail account as the ERP works).
5. **Set up the website server and start it**:
   ```bash
   bash deploy/website-setup.sh you@example.com "Your Name"     # tables, content copied from the ERP, your admin login
   sudo cp deploy/systemd/bajogo-website-api.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now bajogo-website-api
   curl -s http://127.0.0.1:4200/api/v1/health                   # {"status":"ok"}
   ```
   The script prints a temporary admin password once; change it after signing in (Account).
6. **Point the ERP at its new domain, then switch Nginx.** In the ERP's `.env`, set `CLIENT_ORIGIN` and `ERP_PUBLIC_URL` to `https://the-erp-domain`, then:
   ```bash
   sudo systemctl restart bajogo-erp-api
   sudo bash deploy/apply-nginx.sh the-erp-domain
   ```
   The script requests the ERP domain's certificate if needed, backs up the current Nginx files, and puts them back if the check fails.
7. **Check**: `https://bajogoenterprise.com` shows the website, `https://bajogoenterprise.com/admin` signs you in to the website admin, the contact form arrives in **Enquiries**, and the ERP signs in at its new domain. Tell staff the new ERP address.

The ERP's old website tables stay in its database untouched. Once the new website has run well for a few weeks they can be dropped.

Afterwards, `bash deploy/update.sh` updates both: it backs up both databases, migrates both, and restarts both services.
