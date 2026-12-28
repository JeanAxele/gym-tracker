#!/usr/bin/env bash
# Runs in GitHub Actions (job `publish`), from a checkout of the tested commit.
# Adds the built frontend to the `site-build` branch, one commit per version:
# deploy.sh on the server finds the one it needs by its message.
#
#   bash scripts/publish-build.sh <folder with the built app>

set -euo pipefail

site="$(cd "$1" && pwd)"
sha="$(git rev-parse HEAD)"
test -f "$site/index.html" && test -f "$site/sw.js"
printf '{"commit":"%s"}\n' "$sha" > "$site/version.json"  # public: which commit is live

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
if git ls-remote --exit-code --heads origin site-build >/dev/null; then
  git fetch -q --depth 1 origin site-build
  git checkout -q -B site-build FETCH_HEAD
else
  git checkout -q --orphan site-build
fi
git rm -rqf .
git clean -fdxq
cp -R "$site/." .
git add -A -f
git commit -q -m "Build of $sha"
git push -q origin site-build
echo "Published the build of $sha"
