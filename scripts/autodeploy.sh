#!/usr/bin/env bash
# Pull-based auto-deploy: every run checks GitHub `main`; if there is a new
# commit it builds a new image, swaps the container, and rolls back if the
# new version does not become healthy. Safe to run from cron every 2 minutes.
#   FORCE=1 bash scripts/autodeploy.sh     # redeploy even if nothing changed
#
# Everything is inside main() so git can rewrite this file mid-run safely.

APP_DIR="${APP_DIR:-/var/www/aioxo}"
BRANCH="${BRANCH:-main}"
LOG="${LOG:-/var/log/aioxo-deploy.log}"
STATE="${STATE:-/var/lib/aioxo-deploy}"
LOCK=/var/lock/aioxo-deploy.lock
# A commit that failed is retried after this cooldown instead of being skipped
# forever, so a transient failure (DB blip, slow start) self-heals on its own.
RETRY_FAILED_AFTER_SEC="${RETRY_FAILED_AFTER_SEC:-900}"

log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

# Reclaim disk from stopped containers, dangling images and the build cache.
# Runs BEFORE every build so repeated failed deploys can't fill the disk and
# wedge all future builds (the post-success prune alone never runs when deploys
# keep rolling back). Keeps the current aioxo:latest / aioxo:prev images.
reclaim_disk() {
  docker container prune -f >>"$LOG" 2>&1 || true
  docker image prune -f >>"$LOG" 2>&1 || true
  docker builder prune -f >>"$LOG" 2>&1 || true
  local avail
  avail=$(df -Pm "$APP_DIR" | awk 'NR==2{print $4}')
  log "disk free after reclaim: ${avail}MB"
  # Last resort: if still very low, drop the build cache entirely.
  if [ -n "$avail" ] && [ "$avail" -lt 2048 ]; then
    log "low disk (${avail}MB) — pruning all reclaimable docker data"
    docker buildx prune -af >>"$LOG" 2>&1 || true
    docker image prune -af --filter "label!=keep" >>"$LOG" 2>&1 || true
  fi
}

healthy() {
  for _ in $(seq 1 40); do
    curl -fsS -m 4 http://127.0.0.1:3000/api/health >/dev/null 2>&1 && return 0
    sleep 3
  done
  return 1
}

# Print what is actually running and how the public proxy is wired. Goes to
# stdout so it shows up in the GitHub Actions SSH log, not just the file.
diagnose() {
  echo "----- docker ps -----"
  docker ps --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Ports}}' 2>&1 || true
  echo "----- pm2 -----"
  if command -v pm2 >/dev/null 2>&1; then pm2 list 2>&1 || true; else echo "(no pm2)"; fi
  echo "----- listening ports -----"
  ss -tlnp 2>/dev/null | grep -E ':(80|443|3000|3001|3002|8080)' || echo "(none of 80/443/3000/3001 shown)"
  echo "----- nginx proxy targets -----"
  nginx -T 2>/dev/null | grep -E "proxy_pass|server_name|listen " | sed 's/^[[:space:]]*//' | sort -u | head -40 || echo "(nginx -T failed)"
}

# The app may still be served by an old pm2/node process holding the port nginx
# proxies to, while Docker runs alongside on :3000 — so public traffic never
# reaches the fresh container. Stop any such legacy process.
stop_legacy() {
  if command -v pm2 >/dev/null 2>&1; then
    echo "stopping legacy pm2 processes (freeing the public upstream port)"
    pm2 delete all >/dev/null 2>&1 || true
    pm2 save --force >/dev/null 2>&1 || true
  fi
}

main() {
  cd "$APP_DIR" 2>/dev/null || { echo "no app dir $APP_DIR"; exit 1; }
  exec 9>"$LOCK"
  if [ -n "${FORCE:-}" ]; then
    # A forced run (from the GitHub Actions deploy) must be visible and must not
    # silently die on the lock the 2-min cron holds. Always print the current
    # server state + recent deploy log first, then WAIT for the lock.
    echo "===== FORCE run: pre-lock server diagnostics ====="
    diagnose
    echo "----- recent deploy log (last 50 lines) -----"
    tail -n 50 "$LOG" 2>/dev/null || echo "(no deploy log at $LOG)"
    echo "----- waiting up to 300s for the deploy lock -----"
    flock -w 300 9 || { echo "another deploy has held the lock >300s — aborting this run"; exit 1; }
  else
    flock -n 9 || exit 0                      # cron run: another deploy is in progress
  fi
  mkdir -p "$STATE"

  git fetch -q origin "$BRANCH" 2>>"$LOG" || { log "git fetch failed"; reclaim_disk; exit 1; }
  NEW=$(git rev-parse "origin/$BRANCH")
  DEPLOYED=$(cat "$STATE/deployed" 2>/dev/null || echo none)
  FAILED=$(cat "$STATE/failed" 2>/dev/null || echo none)

  if [ -z "${FORCE:-}" ]; then
    [ "$NEW" = "$DEPLOYED" ] && exit 0
    if [ "$NEW" = "$FAILED" ]; then
      # Retry a previously failed commit once the cooldown has elapsed, instead
      # of skipping it forever — most failures here are transient.
      failed_age=$(( $(date +%s) - $(stat -c %Y "$STATE/failed" 2>/dev/null || echo 0) ))
      if [ "$failed_age" -lt "$RETRY_FAILED_AFTER_SEC" ]; then
        exit 0
      fi
      log "retrying previously failed ${NEW:0:7} after ${failed_age}s cooldown"
    fi
  fi

  log "deploying ${NEW:0:7}: $(git log -1 --format=%s "origin/$BRANCH")"
  git checkout -q -B "$BRANCH" "origin/$BRANCH" && git reset -q --hard "origin/$BRANCH"

  echo "===== BEFORE (current server state) ====="
  diagnose
  stop_legacy                                 # free the public upstream port from old pm2/node

  reclaim_disk                                # free space before building

  docker image inspect aioxo:latest >/dev/null 2>&1 && docker tag aioxo:latest aioxo:prev

  if ! docker compose build >>"$LOG" 2>&1; then
    log "BUILD FAILED for ${NEW:0:7} — old version keeps running"
    tail -n 30 "$LOG"                          # surface the real build error in the Actions log
    echo "$NEW" > "$STATE/failed"
    reclaim_disk                              # don't let the failed build's layers linger
    exit 1
  fi

  # --force-recreate so the fresh image always replaces the running container,
  # --remove-orphans to clear any stale service holding the port.
  docker compose up -d --force-recreate --remove-orphans >>"$LOG" 2>&1
  if healthy; then
    echo "$NEW" > "$STATE/deployed"
    rm -f "$STATE/failed"
    docker image prune -f >>"$LOG" 2>&1
    log "OK — ${NEW:0:7} is live on :3000"
    # Point the public reverse proxy at the fresh container and reload it.
    if command -v nginx >/dev/null 2>&1; then
      if nginx -t >>"$LOG" 2>&1; then
        systemctl reload nginx >>"$LOG" 2>&1 || service nginx reload >>"$LOG" 2>&1 || true
        echo "nginx reloaded"
      else
        echo "nginx config test FAILED — not reloading"
      fi
    fi
    echo "===== AFTER ====="
    diagnose
    echo "localhost:3000 health:"; curl -s -m 8 http://127.0.0.1:3000/api/health 2>&1; echo
    echo "public  health:";        curl -s -m 8 https://aioxo.in/api/health 2>&1; echo
  else
    log "NEW VERSION UNHEALTHY — rolling back"
    echo "$NEW" > "$STATE/failed"
    if docker image inspect aioxo:prev >/dev/null 2>&1; then
      docker tag aioxo:prev aioxo:latest
      docker compose up -d --no-build >>"$LOG" 2>&1
      healthy && log "rolled back to previous image" || log "ROLLBACK ALSO UNHEALTHY — check: docker logs aioxo"
    fi
    exit 1
  fi
}

main "$@"
exit $?
