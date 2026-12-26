#!/usr/bin/env bash
# Pulls upstream into this fork. The result is always upstream's tree plus the fork layer
# (fork/, .claude/CLAUDE.md, docs/fork.md, .github/workflows/fork-*) with the brand applied,
# so upstream changes never need hand-resolving. Leaves the merge staged for review.
#   fork/sync.sh [upstream ref, default upstream/main]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
ref="${1:-upstream/main}"

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "Commit or stash local changes first." >&2
  exit 1
fi
# Upstream's release tags reuse this fork's version numbers, so they are never fetched.
git fetch --quiet --no-tags upstream
if git merge-base --is-ancestor "$ref" HEAD; then
  echo "Already contains $ref."
  exit 0
fi

layer=$(mktemp -d)
trap 'rm -rf "$layer"' EXIT
# Fork layer paths never contain spaces.
paths=$(git ls-files -- fork .claude/CLAUDE.md docs/fork.md '.github/workflows/fork-*')
# shellcheck disable=SC2086
git archive HEAD -- $paths | tar -x -C "$layer"

git merge --quiet --no-commit -s ours "$ref"
git read-tree -u --reset "$ref"
cp -R "$layer"/. .
# shellcheck disable=SC2086
git add -- $paths

pnpm install --frozen-lockfile
node fork/brand.mjs
# Upstream has no such files, so git add -u would miss them.
git add -- 'apps/www/src/pages/[[]support]*' apps/www/src/support-plans.ts apps/web/src/pages/auth/BrandLogo.tsx
icons=$(node fork/icons.mjs | sed -n 's/^wrote //p')
node fork/brand.mjs --check
# read-tree already staged upstream's new files and -u keeps untracked local files out of the
# merge, so only the icons, which include files upstream lacks, are added by name.
# shellcheck disable=SC2086
git add -u -- . && git add -- $icons

echo "Merged $ref with the fork layer. Review, run checks, then: git commit"
