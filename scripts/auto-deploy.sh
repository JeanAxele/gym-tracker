#!/usr/bin/env bash
# Hands-off deploy. Runs ON THE SERVER as an alwaysdata scheduled task (every 5 minutes):
#
#   bash $HOME/gym-tracker/scripts/auto-deploy.sh
#
# If main has a new commit AND all its GitHub checks are green: snapshot the
# database, run deploy.sh on that exact commit, and go back to the previous
# version if anything fails. A commit that failed is not tried again.
#
# Pause: touch ~/gym-data/auto-deploy/paused      Resume: rm that file
# Log:   ~/gym-data/auto-deploy/log               Live version: /version.json

set -euo pipefail

main() {
  APP_DIR="${APP_DIR:-$HOME/gym-tracker}"
  BRANCH="${BRANCH:-main}"
  DB_FILE="${DB_FILE:-$HOME/gym-data/gym.db}"
  STATE_DIR="${STATE_DIR:-$HOME/gym-data/auto-deploy}"
  TOKEN_FILE="${ALWAYSDATA_TOKEN_FILE:-$HOME/.config/alwaysdata/token}"
  CHECKS_API="${CHECKS_API:-https://api.github.com/repos/JeanAxele/gym-tracker/commits}"
  REQUIRED_CHECKS="${REQUIRED_CHECKS:-backend frontend e2e publish}"
  KEEP_SNAPSHOTS="${KEEP_SNAPSHOTS:-10}"
  PY="$APP_DIR/.venv/bin/python"

  mkdir -p "$STATE_DIR"
  chmod 700 "$STATE_DIR"
  [ -e "$STATE_DIR/paused" ] && exit 0
  # One at a time: a run by hand must not meet the scheduled one.
  exec 9> "$STATE_DIR/lock"
  flock -n 9 || exit 0

  cd "$APP_DIR"
  git fetch -q --prune origin
  old="$(git rev-parse HEAD)"
  new="$(git rev-parse "origin/$BRANCH")"
  [ "$old" = "$new" ] && exit 0
  [ "$(cat "$STATE_DIR/failed" 2>/dev/null || true)" = "$new" ] && exit 0
  checks_green "$new" || exit 0

  # Without the token the site cannot be restarted and new code would not load.
  if [ ! -s "$TOKEN_FILE" ]; then
    log "STOPPED: no alwaysdata API token in $TOKEN_FILE"
    exit 1
  fi

  log "deploying ${new:0:7} (live: ${old:0:7})"
  snapshot="$STATE_DIR/gym-$(date +%Y%m%d-%H%M%S)-${old:0:7}.db"
  copy_db "$DB_FILE" "$snapshot"
  revision_before="$(db_revision)"

  # A copy, because the deploy replaces the files in scripts/ while running.
  runner="$(mktemp)"
  trap 'rm -f "$runner"' EXIT
  git show "$new:scripts/deploy.sh" > "$runner"

  if DEPLOY_REF="$new" bash "$runner" >> "$STATE_DIR/log" 2>&1 < /dev/null; then
    rm -f "$STATE_DIR/failed"
    log "OK ${new:0:7} is live"
    prune
    exit 0
  fi

  echo "$new" > "$STATE_DIR/failed"
  log "FAILED ${new:0:7}, going back to ${old:0:7}"
  # Old code cannot run on a newer schema: undo the migration from the snapshot,
  # and keep the failed database too, so nothing is ever lost.
  if [ "$(db_revision)" != "$revision_before" ]; then
    copy_db "$DB_FILE" "$STATE_DIR/failed-${new:0:7}.db"
    copy_db "$snapshot" "$DB_FILE"
    log "database restored from $snapshot (failed copy kept)"
  fi
  if DEPLOY_REF="$old" bash "$runner" >> "$STATE_DIR/log" 2>&1 < /dev/null; then
    log "ROLLED BACK, ${old:0:7} is live"
  else
    log "ROLLBACK FAILED: the site needs attention"
  fi
  exit 1
}

log() { printf '%s %s\n' "$(date '+%F %T')" "$*" | tee -a "$STATE_DIR/log"; }

# SQLite's own backup API: safe while the site is running.
copy_db() {
  "$PY" - "$1" "$2" <<'PYTHON'
import os, sqlite3, sys
source, target = sys.argv[1:]
if not os.path.isfile(source):
    sys.exit(f"database not found: {source}")
with sqlite3.connect(source, timeout=30) as src, sqlite3.connect(target, timeout=30) as dst:
    src.backup(dst)
os.chmod(target, 0o600)
PYTHON
}

db_revision() {
  "$PY" - "$DB_FILE" <<'PYTHON'
import sqlite3, sys
print(sqlite3.connect(sys.argv[1], timeout=30).execute("select version_num from alembic_version").fetchone()[0])
PYTHON
}

# True only when every required check ran on this commit and none failed.
checks_green() {
  curl -fsS -m 30 "$CHECKS_API/$1/check-runs?per_page=100" 2>/dev/null |
    "$PY" -c '
import json, sys
runs = [r for r in json.load(sys.stdin)["check_runs"] if r["app"]["slug"] == "github-actions"]
green = {r["name"] for r in runs if r["conclusion"] == "success"}
bad = [r for r in runs if r["conclusion"] not in ("success", "skipped", "neutral")]
sys.exit(bool(bad) or not set(sys.argv[1:]) <= green)
' $REQUIRED_CHECKS 2>/dev/null
}

prune() {
  ls -1t "$STATE_DIR"/gym-*.db 2>/dev/null | tail -n "+$((KEEP_SNAPSHOTS + 1))" | while read -r file; do
    rm -f "$file"
  done
}

main "$@"
