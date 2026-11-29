#!/usr/bin/env bash
# One-time setup on the VPS: installs Docker, switches the app from pm2 to
# Docker with a rollback if anything fails, and turns on auto-deploy (2 min).
#   cd /var/www/aioxo && bash scripts/setup-docker-server.sh
set -u
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR" || exit 1
[ -f .env ] || { echo "Missing $APP_DIR/.env — the app's secrets file must exist first."; exit 1; }

echo "== 1. Docker"
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh || true
  if ! command -v docker >/dev/null 2>&1 || ! dpkg -s docker-compose-plugin >/dev/null 2>&1; then
    # Older Ubuntu (e.g. 20.04): the convenience script asks for a package that does not
    # exist there, but it has already added Docker's apt repo — install just what we need.
    apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin docker-buildx-plugin \
      || { echo "Docker install failed"; exit 1; }
  fi
fi
systemctl enable --now docker >/dev/null 2>&1
docker compose version || { echo "docker compose plugin missing"; exit 1; }

echo "== 2. Build the image (the current site keeps running meanwhile)"
docker compose build || { echo "BUILD FAILED — nothing was changed on the live site"; exit 1; }

echo "== 3. Switch pm2 -> Docker"
PM2_WAS_RUNNING=0
if command -v pm2 >/dev/null 2>&1 && pm2 describe aioxo >/dev/null 2>&1; then
  PM2_WAS_RUNNING=1
  pm2 stop aioxo >/dev/null
fi
docker compose up -d
OK=0
for _ in $(seq 1 40); do
  curl -fsS -m 4 http://127.0.0.1:3000/api/health >/dev/null 2>&1 && { OK=1; break; }
  sleep 3
done
if [ "$OK" != 1 ]; then
  echo "Docker version did not become healthy — going back to pm2"
  docker compose logs --tail=40 app
  docker compose down
  [ "$PM2_WAS_RUNNING" = 1 ] && pm2 start aioxo >/dev/null
  exit 1
fi
command -v pm2 >/dev/null 2>&1 && pm2 save >/dev/null 2>&1   # keep pm2 from restarting it on reboot

echo "== 4. Auto-deploy"
mkdir -p /var/lib/aioxo-deploy
git rev-parse HEAD > /var/lib/aioxo-deploy/deployed
cat > /etc/cron.d/aioxo-autodeploy <<CRON
*/2 * * * * root APP_DIR=$APP_DIR bash $APP_DIR/scripts/autodeploy.sh >/dev/null 2>&1
CRON
chmod 644 /etc/cron.d/aioxo-autodeploy

echo
curl -s http://127.0.0.1:3000/api/health; echo
echo "DONE — running in Docker. Auto-deploy checks GitHub main every 2 minutes."
echo "Deploy log: tail -f /var/log/aioxo-deploy.log     App log: docker logs -f aioxo"
