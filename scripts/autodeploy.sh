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

main() {
  exec 9>"$LOCK"
  flock -n 9 || exit 0                       # another deploy is running
  mkdir -p "$STATE"
  cd "$APP_DIR" || { log "no app dir $APP_DIR"; exit 1; }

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

  reclaim_disk                                # free space before building

  docker image inspect aioxo:latest >/dev/null 2>&1 && docker tag aioxo:latest aioxo:prev

  if ! docker compose build >>"$LOG" 2>&1; then
    log "BUILD FAILED for ${NEW:0:7} — old version keeps running"
    echo "$NEW" > "$STATE/failed"
    reclaim_disk                              # don't let the failed build's layers linger
    exit 1
  fi

  docker compose up -d >>"$LOG" 2>&1
  if healthy; then
    echo "$NEW" > "$STATE/deployed"
    rm -f "$STATE/failed"
    docker image prune -f >>"$LOG" 2>&1
    log "OK — ${NEW:0:7} is live"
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
