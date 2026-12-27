#!/usr/bin/env bash
# Deploy gym-tracker on alwaysdata. Runs ON THE SERVER.
#
#   From the PC:     powershell -File scripts/deploy.ps1
#   On the server:   bash ~/gym-tracker/scripts/deploy.sh
#
# Steps: pull main (fast-forward only) → backend deps → DB backup + alembic
# upgrade (only when a migration is pending) → frontend build into a temp dir,
# then swapped in (the live site keeps serving the old build meanwhile) →
# site restart through the alwaysdata API.
#
# Restart needs an alwaysdata API token in $TOKEN_FILE (chmod 600). Create it
# at https://admin.alwaysdata.com/token/ and save it ON THE SERVER only.
# Without it the script still deploys and asks for a manual restart.

set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/gym-tracker}"
BRANCH="${BRANCH:-main}"
# Exact commit to publish. auto-deploy.sh sets it (tested commit, or the old one on rollback).
REF="${DEPLOY_REF:-origin/$BRANCH}"
DB_FILE="${DB_FILE:-$HOME/gym-data/gym.db}"
TOKEN_FILE="${ALWAYSDATA_TOKEN_FILE:-$HOME/.config/alwaysdata/token}"
ACCOUNT="${ALWAYSDATA_ACCOUNT:-$(whoami)}"
SITE_URL="${SITE_URL:-https://gymtracker.alwaysdata.net}"
PY="$APP_DIR/.venv/bin/python"

step() { printf '\n==> %s\n' "$*"; }

cd "$APP_DIR"

step "git: $BRANCH"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Tracked files modified on the server, aborting:" >&2
  git status --short --untracked-files=no >&2
  exit 1
fi
git fetch --prune origin
# Files created by hand on the server and later committed (e.g. backend/site_entry.py)
# block the checkout as "untracked would be overwritten": drop them only if identical.
for f in $(git diff --name-only HEAD "$REF" --diff-filter=A); do
  if [ -f "$f" ] && ! git ls-files --error-unmatch "$f" >/dev/null 2>&1; then
    if git show "$REF:$f" | cmp -s - "$f"; then
      rm "$f"
    else
      echo "Untracked $f differs from the repo version, aborting." >&2
      exit 1
    fi
  fi
done
git checkout -q -B "$BRANCH" "$REF"
git log --oneline -1

step "backend: dependencies"
"$PY" -m pip install -q -r backend/requirements.txt

step "backend: migrations"
cd backend
current="$("$PY" -m alembic current 2>/dev/null | awk '{print $1}' | tail -1)"
head="$("$PY" -m alembic heads 2>/dev/null | awk '{print $1}' | tail -1)"
if [ "$current" != "$head" ]; then
  if [ -f "$DB_FILE" ]; then
    backup="$DB_FILE.backup-$(date +%Y%m%d-%H%M%S)"
    cp -p "$DB_FILE" "$backup"
    echo "DB backup: $backup"
  fi
  "$PY" -m alembic upgrade head
else
  echo "already at $head"
fi
cd "$APP_DIR"

step "frontend: build"
cd frontend
npm ci --no-audit --no-fund --loglevel=error
rm -rf dist-next
VITE_API_BASE_URL=/api npx vite build --outDir dist-next --emptyOutDir --logLevel warn
printf '{"commit":"%s"}\n' "$(git rev-parse HEAD)" > dist-next/version.json  # public: which commit is live
test -f dist-next/index.html && test -f dist-next/sw.js
rm -rf dist-old
[ -d dist ] && mv dist dist-old
mv dist-next dist
rm -rf dist-old
cd "$APP_DIR"

step "restart site"
if [ -s "$TOKEN_FILE" ]; then
  auth="$(tr -d '[:space:]' < "$TOKEN_FILE") account=$ACCOUNT:"
  site_id="${ALWAYSDATA_SITE_ID:-$(curl -fsS --user "$auth" https://api.alwaysdata.com/v1/site/ \
    | "$PY" -c 'import json,sys; print(json.load(sys.stdin)[0]["id"])')}"
  curl -fsS -X POST --user "$auth" "https://api.alwaysdata.com/v1/site/$site_id/restart/" >/dev/null
  echo "restarted site $site_id"
else
  echo "No API token in $TOKEN_FILE: restart the site from https://admin.alwaysdata.com (Web > Sites)."
fi

step "check $SITE_URL"
# The backend takes a few seconds to come back after a restart (502 meanwhile).
for i in $(seq 1 20); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "$SITE_URL/")"
  api="$(curl -s -o /dev/null -w '%{http_code}' "$SITE_URL/api/auth/me")"
  [ "$code" = "200" ] && [ "$api" = "401" ] && break
  sleep 3
done
echo "GET / -> $code"
echo "GET /api/auth/me -> $api (401 = API up, not logged in)"
if [ "$code" != "200" ] || [ "$api" != "401" ]; then
  echo "Site check FAILED" >&2
  exit 1
fi
echo "Deploy OK"
