#!/usr/bin/env bash
# Deploy gym-tracker on alwaysdata. Runs ON THE SERVER.
#
#   From the PC:     powershell -File scripts/deploy.ps1
#   On the server:   bash ~/gym-tracker/scripts/deploy.sh
#
# Steps: get the frontend GitHub has built for this commit → pull main →
# backend deps → DB backup + alembic upgrade (only when a migration is pending)
# → swap the frontend in → site restart through the alwaysdata API.
#
# Nothing is built here: npm needs more memory than the server allows (the
# process was killed). The builds are on the `site-build` branch, see
# publish-build.sh. The previous one stays in frontend/dist-old for a rollback.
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

BUILD_WAIT_SECONDS="${BUILD_WAIT_SECONDS:-600}"  # GitHub publishes the build just after the tests

step() { printf '\n==> %s\n' "$*"; }
built_from() { sed -n 's/.*"commit":"\([0-9a-f]*\)".*/\1/p' "$1/version.json" 2>/dev/null || true; }
find_build() {
  git fetch -q origin "+refs/heads/site-build:refs/remotes/origin/site-build" 2>/dev/null || return 0
  git log -1 --format=%H --fixed-strings --grep="Build of $1" origin/site-build
}

cd "$APP_DIR"

step "git: $BRANCH"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Tracked files modified on the server, aborting:" >&2
  git status --short --untracked-files=no >&2
  exit 1
fi
git fetch --prune origin
sha="$(git rev-parse "$REF^{commit}")"

# First of all, so that a missing build stops here with nothing changed.
step "frontend: build of ${sha:0:7}"
rm -rf frontend/dist-next
if [ "$(built_from frontend/dist)" = "$sha" ]; then
  echo "already in place"
elif [ "$(built_from frontend/dist-old)" = "$sha" ]; then
  cp -a frontend/dist-old frontend/dist-next
  echo "taken from the previous version"
else
  build="$(find_build "$sha")"
  waited=0
  while [ -z "$build" ] && [ "$waited" -lt "$BUILD_WAIT_SECONDS" ]; do
    [ "$waited" = 0 ] && echo "waiting for GitHub to publish it"
    sleep 10
    waited=$((waited + 10))
    build="$(find_build "$sha")"
  done
  if [ -z "$build" ]; then
    echo "No build for $sha: check the publish job on GitHub Actions." >&2
    exit 1
  fi
  mkdir -p frontend/dist-next
  git archive "$build" | tar -x -C frontend/dist-next
  test -f frontend/dist-next/index.html && test -f frontend/dist-next/sw.js
  [ "$(built_from frontend/dist-next)" = "$sha" ]
  echo "downloaded"
fi

step "git: checkout"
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
git checkout -q -B "$BRANCH" "$sha"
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

if [ -d frontend/dist-next ]; then
  step "frontend: swap"
  rm -rf frontend/dist-old
  if [ -d frontend/dist ]; then mv frontend/dist frontend/dist-old; fi
  mv frontend/dist-next frontend/dist
fi
rm -rf frontend/node_modules  # left by the builds once made here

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
