#!/usr/bin/env bash
set -euo pipefail

base=${1:-$(git merge-base origin/main HEAD)}
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'git -C "$root" worktree remove --force "$tmp/base" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT

count() {
  (cd "$1" && bun lint --no-script -f json >"$tmp/raw.json" 2>"$tmp/err.log" || true)
  jq -e 'length > 0' "$tmp/raw.json" >/dev/null 2>&1 ||
    { echo "bun lint produced no report in $1" >&2; cat "$tmp/err.log" "$tmp/raw.json" >&2; exit 2; }
  jq -r --arg dir "$(cd "$1" && pwd -P)/" '.[] | select(.errorCount > 0)
    | "\(.filePath | ltrimstr($dir))\t\(.errorCount)"' "$tmp/raw.json" | sort > "$2"
  rm -f "$tmp/raw.json"
}

count "$root" "$tmp/head.tsv"
if [ "$(git -C "$root" rev-parse "$base")" = "$(git -C "$root" rev-parse HEAD)" ]; then
  cp "$tmp/head.tsv" "$tmp/base.tsv"
else
  git -C "$root" worktree add -q --detach "$tmp/base" "$base"
  ln -s "$root/node_modules" "$tmp/base/node_modules"
  # Lint the base with this commit's rules. Bun also reads oxlint and ESLint configs, and goes into
  # oxlint mode if package.json lists oxlint, so replace all of those.
  rm -f "$tmp/base"/{.oxlintrc.json,.oxlintrc.jsonc,.eslintrc*,eslint.config.*,.eslintignore}
  cp "$root/bunfig.toml" "$root/package.json" "$tmp/base/"
  count "$tmp/base" "$tmp/base.tsv"
fi

total() { awk -F'\t' '{s+=$2} END {print s+0}' "$1"; }
head_total=$(total "$tmp/head.tsv")
base_total=$(total "$tmp/base.tsv")

regressions=$(join -t $'\t' -a 1 -e 0 -o 0,1.2,2.2 "$tmp/head.tsv" "$tmp/base.tsv" |
  awk -F'\t' '$2 > $3 {printf "%s: %d -> %d\n", $1, $3, $2}')

report="Lint errors: base $(git -C "$root" rev-parse --short "$base") has $base_total, this commit has $head_total."
if [ -n "$regressions" ]; then
  report="$report
Files with more errors than the base:
$regressions"
fi
echo "$report"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '### Lint ratchet\n\n```\n%s\n```\n' "$report" >> "$GITHUB_STEP_SUMMARY"

if [ -n "$regressions" ]; then
  echo "Lint ratchet failed: fix the new errors (run: bun lint --no-script <file>)." >&2
  exit 1
fi
