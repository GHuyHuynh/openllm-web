#!/usr/bin/env bash
# Lint ratchet task: fix the ESLint errors in ONE file of main, open a small
# PR labelled factory:ratchet, review it and auto-merge it. Run daily.
# Picks the file with the fewest errors, so each PR stays small and safe.
#
# Usage: factory/ratchet.sh
# Exit:  0 PR auto-merge enabled or nothing to do, 3 needs a human,
#        4 review rejected, 5 the fix did not pass the checks.
set -euo pipefail
source "$(dirname "$0")/lib.sh"
require_pi
new_worktree "ratchet-$(date -u +%Y%m%d%H%M)"

# Only one ratchet PR in flight at a time.
open=$(gh pr list -R "$REPO" --state open --label factory:ratchet --json number --jq '.[0].number // empty')
if [ -n "$open" ]; then echo "ratchet: PR #$open is still open; skipping."; exit 0; fi

# Files with errors, fewest first. Skip paths auto-merge would refuse.
pnpm exec eslint . -f json -o "$LOGS/eslint.json" >/dev/null 2>&1 || true
# Files the ratchet already gave up on have an open "lint ratchet: <file>" issue.
skipped=$(gh issue list -R "$REPO" --state open --search 'in:title "lint ratchet:"' --json title \
  --jq '.[].title | select(startswith("lint ratchet: ")) | ltrimstr("lint ratchet: ")')
target=$(jq -r --arg root "$WT/" '.[] | select(.errorCount > 0)
  | "\(.errorCount)\t\(.filePath | ltrimstr($root))"' "$LOGS/eslint.json" |
  grep -vE $'\t(\\.github/|factory/|eslint\\.config|vite\\.config)' |
  { if [ -n "$skipped" ]; then grep -vF -f <(sed 's/^/\t/' <<<"$skipped"); else cat; fi; } |
  sort -n | head -1 | cut -f2)
if [ -z "$target" ]; then echo "ratchet: no ESLint errors left on main. Make 'pnpm lint' a hard check in ci.yml."; exit 0; fi

slug=$(basename "$target" | sed 's/\.[^.]*$//; s/[^A-Za-z0-9]\+/-/g' | tr 'A-Z' 'a-z')
branch="chore/lint-ratchet-$slug"
git switch -q -C "$branch"
before=$(pnpm exec eslint "$target" -f json 2>/dev/null | jq '[.[].errorCount] | add' || true)

run_stage implementer ratchet high none "Target file: $target
Branch (already checked out): $branch
Current errors in the file:
$(pnpm exec eslint "$target" 2>/dev/null || true)" "NEXT: review   or   NEXT: handoff" >/dev/null

# Verify with code, not with the agent's report.
# On failure, hand the file to a human so tomorrow's run picks another one.
fail() {
  echo "ratchet: $1" >&2
  git -C "$WT" checkout -q -- . ; git -C "$WT" clean -qfd -e .factory-logs
  gh issue create -R "$REPO" --label factory:needs-human --title "lint ratchet: $target" \
    --body "factory: the daily lint ratchet could not fix the ESLint errors in \`$target\` on its own: $1. Fix them by hand, or close this issue to let the ratchet try again." >/dev/null
  exit 5
}
changed=$(git diff --name-only HEAD; git diff --name-only origin/main...HEAD)
others=$(sort -u <<<"$changed" | grep -vxF "$target" | grep -v '^$' || true)
[ -z "$others" ] || fail "the fix changed other files: $others"
after=$(pnpm exec eslint "$target" -f json 2>/dev/null | jq '[.[].errorCount] | add' || true)
[ "${after:-1}" -eq 0 ] || fail "$target still has $after ESLint errors"
pnpm build >"$LOGS/build.log" 2>&1 || { git checkout -q -- index.html 2>/dev/null; fail "pnpm build failed (see $LOGS/build.log)"; }
git checkout -q -- index.html 2>/dev/null || true
"$FACTORY/ci/lint-ratchet.sh" origin/main || fail "the lint ratchet check failed"

if [ -n "$(git status --porcelain -- "$target")" ]; then
  git add -- "$target"
  git commit -q -m "chore(lint): fix ESLint errors in $target"
fi
[ "$(git rev-list --count origin/main..HEAD)" -gt 0 ] || fail "nothing to commit"
git push -q -f -u origin "$branch"
pr_url=$(gh pr create -R "$REPO" --base main --head "$branch" --label factory:ratchet \
  --title "chore(lint): fix ESLint errors in $target" --body "$(cat <<BODY
## What

Fixes the $before ESLint error(s) in \`$target\`. No other file changes.

## Why

Daily lint ratchet: \`main\` has pre-existing ESLint errors. Each day the
factory fixes the file with the fewest, until \`pnpm lint\` passes and can
become a hard check.

## Checks

- \`pnpm exec eslint $target\`: 0 errors (was $before)
- \`pnpm build\`: passes
- \`factory/ci/lint-ratchet.sh\`: no file got worse

Opened by the factory lint ratchet (\`factory/ratchet.sh\`).
BODY
)")
echo "ratchet: opened $pr_url"
review_and_merge "${pr_url##*/}" "This is a lint ratchet PR. Acceptance criteria:
- Only $target changes.
- Its ESLint errors are fixed by real code changes, not by eslint-disable comments, @ts-ignore, or by changing behaviour.
- Behaviour is unchanged (pure refactor), and pnpm build passes."
