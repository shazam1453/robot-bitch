#!/bin/bash
# Sets up blade walker on a new Ubuntu 24.04 droplet. Run as root. Safe to run again.
set -euo pipefail
REPO=${REPO:-https://github.com/shazam1453/robot-bitch.git}
[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }
export DEBIAN_FRONTEND=noninteractive

if [ ! -f /etc/bladewalker.env ]; then
  read -rp "Domain [bladewalker.art]: " DOMAIN; DOMAIN=${DOMAIN:-bladewalker.art}
  read -rp "Resend API key (press Enter to add it later): " KEY
  read -rp "Inbox for writers' replies (a real address you check): " REPLY
  umask 077
  cat > /etc/bladewalker.env <<ENV
SITE_URL="https://$DOMAIN"
DATA_DIR="/srv/bladewalker/data"
RESEND_API_KEY="$KEY"
MAIL_FROM="blade walker <submissions@$DOMAIN>"
REPLY_TO="$REPLY"
OPENAI_API_KEY=""
ENV
  umask 022
fi

echo "== Installing software (a few minutes)"
apt-get update -q
apt-get install -yq postgresql python3-flask python3-psycopg2 gunicorn caddy git curl ufw unattended-upgrades
if [ "$(free -m | awk '/Swap/{print $2}')" = 0 ] && [ ! -f /swapfile ]; then   # helps small droplets
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab || rm -f /swapfile
fi

echo "== Accounts, folders and database"
id bladewalker >/dev/null 2>&1 || useradd --system --home /nonexistent --shell /usr/sbin/nologin bladewalker
id bwdeploy >/dev/null 2>&1 || useradd --system --home /var/lib/bwdeploy --create-home --shell /usr/sbin/nologin bwdeploy
install -d -m 755 /srv/bladewalker /var/lib/bladewalker
install -d -m 755 -o bwdeploy -g bwdeploy /srv/bladewalker/code
install -d -m 711 -o bladewalker -g bladewalker /srv/bladewalker/data
install -d -m 755 -o bladewalker -g bladewalker /srv/bladewalker/data/public /srv/bladewalker/data/public/uploads
install -d -m 700 -o bladewalker -g bladewalker /srv/bladewalker/data/manuscripts
install -d -m 700 -o postgres -g postgres /srv/bladewalker/backups
systemctl enable --now postgresql
as_pg() { (cd / && runuser -u postgres -- "$@"); }
as_pg psql -tAc "select 1 from pg_roles where rolname='bladewalker'" | grep -q 1 || as_pg createuser bladewalker
as_pg psql -tAc "select 1 from pg_database where datname='bladewalker'" | grep -q 1 || as_pg createdb -O bladewalker bladewalker

echo "== Getting the site from GitHub"
[ -d /srv/bladewalker/code/.git ] || runuser -u bwdeploy -- git clone -q --branch main "$REPO" /srv/bladewalker/code
S=/srv/bladewalker/code/server
install -m 755 $S/bw-update $S/bw-admin /usr/local/bin/
install -m 644 $S/bladewalker.service $S/bw-update.service $S/bw-update.timer /etc/systemd/system/
cat > /etc/cron.d/bladewalker <<'CRON'
# Nightly database copy, kept for 14 days
20 4 * * * postgres pg_dump -Fc bladewalker > /srv/bladewalker/backups/db-$(date +\%F).dump && find /srv/bladewalker/backups -name 'db-*.dump' -mtime +14 -delete
CRON

echo "== Firewall and starting up"
ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null; ufw --force enable >/dev/null
systemctl daemon-reload
systemctl enable caddy bladewalker
systemctl start caddy
/usr/local/bin/bw-update first
systemctl enable --now bw-update.timer

if ! as_pg psql -tAc "select 1 from editors where role='admin'" bladewalker | grep -q 1; then
  echo; echo "== Your own login"
  read -rp "Your name: " NAME; read -rp "Your email: " MAIL
  echo; echo "Open this link to choose your password (works once, for 24 hours):"
  bw-admin "$NAME" "$MAIL"
fi
echo; echo "Done. The site updates itself within a minute of every push to GitHub."
