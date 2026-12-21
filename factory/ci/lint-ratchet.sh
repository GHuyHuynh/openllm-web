#!/usr/bin/env bash
# lint-ratchet.sh [base-ref]
#
# main has pre-existing ESLint errors, so "pnpm lint passes" can't be the bar
# yet. The bar is: no file has more ESLint errors than it has at the base
# (default: merge-base with origin/main). Fixing errors is always allowed, and
# main ratchets down to zero over time.
#
# Run from a checkout with node_modules installed. Exit 1 on any regression.
# Writes a summary to $GITHUB_STEP_SUMMARY when set.
set -euo pipefail

base=${1:-$(git merge-base origin/main HEAD)}
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'git -C "$root" worktree remove --force "$tmp/base" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT

# errors per file, as "relative/path<TAB>count", for files with >0 errors
count() { # count <dir> <out>
  (cd "$1" && pnpm exec eslint . -f json -o "$tmp/raw.json" >/dev/null 2>&1 || true)
  [ -s "$tmp/raw.json" ] || { echo "eslint produced no report in $1" >&2; exit 2; }
  jq -r --arg root "$1/" '.[] | select(.errorCount > 0)
    | "\(.filePath | ltrimstr($root))\t\(.errorCount)"' "$tmp/raw.json" | sort > "$2"
  rm -f "$tmp/raw.json"
}

count "$root" "$tmp/head.tsv"
if [ "$(git -C "$root" rev-parse "$base")" = "$(git -C "$root" rev-parse HEAD)" ]; then
  cp "$tmp/head.tsv" "$tmp/base.tsv"
else
  git -C "$root" worktree add -q --detach "$tmp/base" "$base"
  ln -s "$root/node_modules" "$tmp/base/node_modules"
  count "$tmp/base" "$tmp/base.tsv"
fi

total() { awk -F'\t' '{s+=$2} END {print s+0}' "$1"; }
head_total=$(total "$tmp/head.tsv")
base_total=$(total "$tmp/base.tsv")

# files where head has more errors than base (new files count from 0)
regressions=$(join -t $'\t' -a 1 -e 0 -o 0,1.2,2.2 "$tmp/head.tsv" "$tmp/base.tsv" |
  awk -F'\t' '$2 > $3 {printf "%s: %d -> %d\n", $1, $3, $2}')

report="ESLint errors: base $(git -C "$root" rev-parse --short "$base") has $base_total, this commit has $head_total."
if [ -n "$regressions" ]; then
  report="$report
Files with more errors than the base:
$regressions"
fi
echo "$report"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '### Lint ratchet\n\n```\n%s\n```\n' "$report" >> "$GITHUB_STEP_SUMMARY"

if [ -n "$regressions" ]; then
  echo "Lint ratchet failed: fix the new errors (run: pnpm exec eslint <file>)." >&2
  exit 1
fi
