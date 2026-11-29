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

log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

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

  git fetch -q origin "$BRANCH" 2>>"$LOG" || { log "git fetch failed"; exit 1; }
  NEW=$(git rev-parse "origin/$BRANCH")
  DEPLOYED=$(cat "$STATE/deployed" 2>/dev/null || echo none)
  FAILED=$(cat "$STATE/failed" 2>/dev/null || echo none)

  if [ -z "${FORCE:-}" ]; then
    [ "$NEW" = "$DEPLOYED" ] && exit 0
    [ "$NEW" = "$FAILED" ] && exit 0         # do not retry a commit that already failed
  fi

  log "deploying ${NEW:0:7}: $(git log -1 --format=%s "origin/$BRANCH")"
  git checkout -q -B "$BRANCH" "origin/$BRANCH" && git reset -q --hard "origin/$BRANCH"

  docker image inspect aioxo:latest >/dev/null 2>&1 && docker tag aioxo:latest aioxo:prev

  if ! docker compose build >>"$LOG" 2>&1; then
    log "BUILD FAILED for ${NEW:0:7} — old version keeps running"
    echo "$NEW" > "$STATE/failed"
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
