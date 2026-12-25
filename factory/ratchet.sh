#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"

count_errors() {
  { pnpm exec oxlint "$1" -f json 2>/dev/null || true; } |
    jq -e '[.diagnostics[] | select(.severity == "error")] | length'
}
require_pi
new_worktree "ratchet-$(date -u +%Y%m%d%H%M)"

open=$(gh pr list -R "$REPO" --state open --label factory:ratchet --json number --jq '.[0].number // empty')
if [ -n "$open" ]; then echo "ratchet: PR #$open is still open; skipping."; exit 0; fi

pnpm exec oxlint -f json >"$LOGS/oxlint.json" 2>"$LOGS/oxlint.err" || true
jq -e '.number_of_files > 0' "$LOGS/oxlint.json" >/dev/null || { echo "ratchet: oxlint gave no report (see $LOGS/oxlint.err)" >&2; exit 1; }
skipped=$(gh issue list -R "$REPO" --state open --search 'in:title "lint ratchet:"' --json title \
  --jq '.[].title | select(startswith("lint ratchet: ")) | ltrimstr("lint ratchet: ")')
target=$(jq -r '[.diagnostics[] | select(.severity == "error")] | group_by(.filename)[]
  | "\(length)\t\(.[0].filename)"' "$LOGS/oxlint.json" |
  { grep -vE $'\t(\\.github/|\\.agents/|\\.claude/|factory/|vite\\.config)' || true; } |
  { if [ -n "$skipped" ]; then grep -vF -f <(sed 's/^/\t/' <<<"$skipped") || true; else cat; fi; } |
  sort -n | head -1 | cut -f2)
if [ -z "$target" ]; then echo "ratchet: no lint errors to fix on main."; exit 0; fi

slug=$(basename "$target" | sed 's/\.[^.]*$//; s/[^A-Za-z0-9]\+/-/g' | tr 'A-Z' 'a-z')
branch="chore/lint-ratchet-$slug"
git switch -q -C "$branch"
before=$(count_errors "$target")

run_stage implementer ratchet high none "Target file: $target
Branch (already checked out): $branch
Current errors in the file:
$(pnpm exec oxlint "$target" 2>/dev/null || true)" "NEXT: review   or   NEXT: handoff" >/dev/null

fail() {
  echo "ratchet: $1" >&2
  git -C "$WT" checkout -q -- . ; git -C "$WT" clean -qfd -e .factory-logs
  gh issue create -R "$REPO" --label factory:needs-human --title "lint ratchet: $target" \
    --body "factory: the daily lint ratchet could not fix the lint errors in \`$target\` on its own: $1. Fix them by hand, or close this issue to let the ratchet try again." >/dev/null
  exit 5
}
changed=$(git diff --name-only HEAD; git diff --name-only origin/main...HEAD)
others=$(sort -u <<<"$changed" | grep -vxF "$target" | grep -v '^$' || true)
[ -z "$others" ] || fail "the fix changed other files: $others"
after=$(count_errors "$target") || fail "oxlint gave no report for $target"
[ "$after" -eq 0 ] || fail "$target still has $after lint errors"
pnpm build >"$LOGS/build.log" 2>&1 || { git checkout -q -- index.html 2>/dev/null; fail "pnpm build failed (see $LOGS/build.log)"; }
git checkout -q -- index.html 2>/dev/null || true
"$FACTORY/ci/lint-ratchet.sh" origin/main || fail "the lint ratchet check failed"

if [ -n "$(git status --porcelain -- "$target")" ]; then
  git add -- "$target"
  git commit -q -m "chore(lint): fix lint errors in $target"
fi
[ "$(git rev-list --count origin/main..HEAD)" -gt 0 ] || fail "nothing to commit"
git push -q -f -u origin "$branch"
pr_url=$(gh pr create -R "$REPO" --base main --head "$branch" --label factory:ratchet \
  --title "chore(lint): fix lint errors in $target" --body "$(cat <<BODY
## What

Fixes the $before lint error(s) in \`$target\`. No other file changes.

## Why

Daily lint ratchet: \`main\` has pre-existing lint errors. Each day the
factory fixes the file with the fewest, until \`pnpm lint\` passes again.

## Checks

- \`pnpm exec oxlint $target\`: 0 errors (was $before)
- \`pnpm build\`: passes
- \`factory/ci/lint-ratchet.sh\`: no file got worse

Opened by the factory lint ratchet (\`factory/ratchet.sh\`).
BODY
)")
echo "ratchet: opened $pr_url"
review_and_merge "${pr_url##*/}" "This is a lint ratchet PR. Acceptance criteria:
- Only $target changes.
- Its lint errors are fixed by real code changes, not by oxlint-disable or eslint-disable comments, @ts-ignore, or by changing behaviour.
- Behaviour is unchanged (pure refactor), and pnpm build passes."
