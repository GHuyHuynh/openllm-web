#!/usr/bin/env bash
set -euo pipefail

PR=${1:?usage: automerge.sh <pr-number>}
REPO=${REPO:-GHuyHuynh/openllm-web}
MAX_LINES=${FACTORY_AUTOMERGE_MAX_LINES:-500}
PER_DAY=${FACTORY_AUTOMERGE_PER_DAY:-3}
COAUTHOR=${FACTORY_COAUTHOR-Huy Huynh <153124375+GHuyHuynh@users.noreply.github.com>}

DENY_PATHS='^(\.github/|factory/|package\.json$|bun\.lockb?$|vercel\.json$|index\.html$|public/|tsconfig[^/]*\.json$|vite\.config\.|\.claude|\.agents/|(.*/)?(\.?bunfig\.toml|\.oxlintrc\.jsonc?|oxlint\.config\.[a-z]+|\.eslintrc(\.[a-z]+)?|eslint\.config\.[a-z]+|\.eslintignore|\.gitignore)$)'
ALLOW_PATHS='^\.agents/skills/verify-openllm-web/features/[^/]+\.md$'
DENY_MIGRATION='\.version\(|\.stores\(|\.upgrade\('
DENY_SUPPRESSION='(oxlint|eslint)-disable|@ts-ignore|@ts-nocheck|@ts-expect-error'

refuse() {
  echo "automerge: needs a human: $1" >&2
  gh pr comment "$PR" -R "$REPO" --body "factory: approved by the factory reviewer, but not auto-merged: $1. A human needs to review and merge this PR." >/dev/null
  gh pr edit "$PR" -R "$REPO" --add-label factory:needs-human >/dev/null 2>&1 || true
  exit 3
}

changes() { gh pr diff "$PR" -R "$REPO" | grep -E '^[+-]' | grep -vE '^(\+\+\+ |--- )' || true; }

info=$(gh pr view "$PR" -R "$REPO" --json state,isDraft,baseRefName,headRefName,additions,deletions,mergeable,files)
field() { jq -r "$1" <<<"$info"; }

halts=$(gh issue list -R "$REPO" --state open --label factory:halt --json number --jq length)
[ "$halts" -eq 0 ] || refuse "auto-merge is halted (an open issue has the \`factory:halt\` label)"

since=$(date -u -d '24 hours ago' +%Y-%m-%dT%H:%M:%SZ)
merged=$(gh pr list -R "$REPO" --state merged --label factory:automerged --search "merged:>=$since" --json number --jq length)
pending=$(gh pr list -R "$REPO" --state open --label factory:automerged --json number --jq "[.[] | select(.number != $PR)] | length")
[ $((merged + pending)) -lt "$PER_DAY" ] || refuse "the daily auto-merge limit ($PER_DAY) is reached"

[ "$(field .state)" = OPEN ] || refuse "the PR is not open"
[ "$(field .isDraft)" = false ] || refuse "the PR is a draft"
[ "$(field .baseRefName)" = main ] || refuse "the PR does not target main"
[ "$(field .mergeable)" != CONFLICTING ] || refuse "the PR has merge conflicts with main"
lines=$(( $(field .additions) + $(field .deletions) ))
[ "$lines" -le "$MAX_LINES" ] || refuse "it changes $lines lines (limit $MAX_LINES)"

denied=$(field '.files[].path' | grep -E "$DENY_PATHS" | grep -vE "$ALLOW_PATHS" || true)
[ -z "$denied" ] || refuse "it changes protected paths: $(echo "$denied" | paste -sd, - | sed 's/,/, /g')"
code=$(changes | grep -E "$DENY_MIGRATION" | head -1 || true)
[ -z "$code" ] || refuse "it changes a Dexie migration: \`$(cut -c1-120 <<<"$code")\`"
code=$(changes | grep '^+' | grep -E "$DENY_SUPPRESSION" | head -1 || true)
[ -z "$code" ] || refuse "it adds a lint or type suppression: \`$(cut -c1-120 <<<"$code")\`"

reviewed=$(changes | sha256sum)
if gh pr update-branch "$PR" -R "$REPO" >/dev/null 2>&1; then sleep 5; fi
[ "$(changes | sha256sum)" = "$reviewed" ] || refuse "updating the branch with main changed the reviewed diff"
sha=$(gh pr view "$PR" -R "$REPO" --json headRefOid --jq .headRefOid)
branch=$(field .headRefName)

gh api "repos/$REPO/statuses/$sha" -f state=success -f context=factory/review \
  -f description="Approved by the factory reviewer; passed the auto-merge policy" >/dev/null

runs=$(gh api "repos/$REPO/commits/$sha/check-runs?check_name=checks" --jq .total_count)
if [ "$runs" -eq 0 ]; then
  sleep 20
  runs=$(gh api "repos/$REPO/commits/$sha/check-runs?check_name=checks" --jq .total_count)
  [ "$runs" -gt 0 ] || gh workflow run ci.yml -R "$REPO" --ref "$branch"
fi

head_repo=$(gh pr view "$PR" -R "$REPO" --json headRepositoryOwner,headRepository \
  --jq '"\(.headRepositoryOwner.login)/\(.headRepository.name)"')
if [ "$head_repo" = "$REPO" ]; then
  for id in $(gh api "repos/$REPO/actions/runs?head_sha=$sha&status=action_required" --jq '.workflow_runs[].id'); do
    if gh api -X POST "repos/$REPO/actions/runs/$id/approve" >/dev/null; then echo "automerge: approved held CI run $id"
    else echo "automerge: could not approve held CI run $id; approve it in the Actions tab" >&2; fi
  done
fi

gh pr edit "$PR" -R "$REPO" --add-label factory:automerged --remove-label factory:needs-human >/dev/null 2>&1 ||
  gh pr edit "$PR" -R "$REPO" --add-label factory:automerged >/dev/null
body='Co-authored-by: openllm-factory[bot] <41898282+github-actions[bot]@users.noreply.github.com>'
[ -z "$COAUTHOR" ] || body+=$'\n'"Co-authored-by: $COAUTHOR"
gh pr merge "$PR" -R "$REPO" --auto --squash --delete-branch --body "$body"
gh pr comment "$PR" -R "$REPO" --body "factory: approved by the factory reviewer and passed the auto-merge policy. GitHub will merge this PR when the required checks pass. To stop all auto-merging, open an issue with the \`factory:halt\` label." >/dev/null
echo "automerge: enabled for #$PR at ${sha:0:7}"
