#!/usr/bin/env bash
# automerge.sh <pr-number>
#
# Call this only after the factory reviewer approved the PR. Fixed rules, not
# the agent, decide whether the PR may merge without a human. If it may, this
# marks the commit with the `factory/review` status (a required check), makes
# sure the required `checks` CI job runs, and turns on GitHub auto-merge.
# GitHub merges once `checks` passes.
#
# Exit: 0 auto-merge enabled, 3 needs a human (reason commented on the PR).
#
# Env: REPO (owner/name), FACTORY_AUTOMERGE_MAX_LINES (500),
#      FACTORY_AUTOMERGE_PER_DAY (3),
#      FACTORY_COAUTHOR ("Name <email>" credited on every auto-merge; empty = nobody)
set -euo pipefail

PR=${1:?usage: automerge.sh <pr-number>}
REPO=${REPO:-GHuyHuynh/openllm-web}
MAX_LINES=${FACTORY_AUTOMERGE_MAX_LINES:-500}
PER_DAY=${FACTORY_AUTOMERGE_PER_DAY:-3}
COAUTHOR=${FACTORY_COAUTHOR-Huy Huynh <153124375+GHuyHuynh@users.noreply.github.com>}

# Paths a PR may not touch and still merge unattended: CI, the factory itself,
# dependencies, build and deploy config, lint/type config (no loosening rules),
# and agent skills. The app's feature map is the exception: a fix must be able to
# update the behaviour it describes, and the reviewer checks those edits.
DENY_PATHS='^(\.github/|factory/|package\.json$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|vercel\.json$|index\.html$|public/|eslint\.config\.|tsconfig[^/]*\.json$|vite\.config\.|\.claude|\.agents/)'
ALLOW_PATHS='^\.agents/skills/verify-openllm-web/features/[^/]+\.md$'
# Code that needs a human: Dexie migrations, added or removed (users' data
# lives in their browsers), and newly added lint or type suppressions.
DENY_MIGRATION='\.version\(|\.stores\(|\.upgrade\('
DENY_SUPPRESSION='eslint-disable|@ts-ignore|@ts-nocheck|@ts-expect-error'

refuse() {
  echo "automerge: needs a human: $1" >&2
  gh pr comment "$PR" -R "$REPO" --body "factory: approved by the factory reviewer, but not auto-merged: $1. A human needs to review and merge this PR." >/dev/null
  gh pr edit "$PR" -R "$REPO" --add-label factory:needs-human >/dev/null 2>&1 || true
  exit 3
}

# Only the +/- lines of the diff, so a merge of main into the branch that does
# not change the PR's own changes keeps the same fingerprint.
changes() { gh pr diff "$PR" -R "$REPO" | grep -E '^[+-]' | grep -vE '^(\+\+\+ |--- )' || true; }

info=$(gh pr view "$PR" -R "$REPO" --json state,isDraft,baseRefName,headRefName,additions,deletions,mergeable,files)
field() { jq -r "$1" <<<"$info"; }

# 1. Kill switch: any open issue labelled factory:halt stops all auto-merging.
halts=$(gh issue list -R "$REPO" --state open --label factory:halt --json number --jq length)
[ "$halts" -eq 0 ] || refuse "auto-merge is halted (an open issue has the \`factory:halt\` label)"

# 2. Throttle: at most PER_DAY auto-merges per 24 hours, counting ones in flight.
since=$(date -u -d '24 hours ago' +%Y-%m-%dT%H:%M:%SZ)
merged=$(gh pr list -R "$REPO" --state merged --label factory:automerged --search "merged:>=$since" --json number --jq length)
pending=$(gh pr list -R "$REPO" --state open --label factory:automerged --json number --jq "[.[] | select(.number != $PR)] | length")
[ $((merged + pending)) -lt "$PER_DAY" ] || refuse "the daily auto-merge limit ($PER_DAY) is reached"

# 3. Shape of the PR.
[ "$(field .state)" = OPEN ] || refuse "the PR is not open"
[ "$(field .isDraft)" = false ] || refuse "the PR is a draft"
[ "$(field .baseRefName)" = main ] || refuse "the PR does not target main"
[ "$(field .mergeable)" != CONFLICTING ] || refuse "the PR has merge conflicts with main"
lines=$(( $(field .additions) + $(field .deletions) ))
[ "$lines" -le "$MAX_LINES" ] || refuse "it changes $lines lines (limit $MAX_LINES)"

# 4. What it touches.
denied=$(field '.files[].path' | grep -E "$DENY_PATHS" | grep -vE "$ALLOW_PATHS" || true)
[ -z "$denied" ] || refuse "it changes protected paths: $(echo "$denied" | paste -sd, - | sed 's/,/, /g')"
code=$(changes | grep -E "$DENY_MIGRATION" | head -1 || true)
[ -z "$code" ] || refuse "it changes a Dexie migration: \`$(cut -c1-120 <<<"$code")\`"
code=$(changes | grep '^+' | grep -E "$DENY_SUPPRESSION" | head -1 || true)
[ -z "$code" ] || refuse "it adds a lint or type suppression: \`$(cut -c1-120 <<<"$code")\`"

# 5. Bring the branch up to date with main, so the required CI runs the
#    current workflow, and make sure the reviewed changes did not change.
reviewed=$(changes | sha256sum)
if gh pr update-branch "$PR" -R "$REPO" >/dev/null 2>&1; then sleep 5; fi
[ "$(changes | sha256sum)" = "$reviewed" ] || refuse "updating the branch with main changed the reviewed diff"
sha=$(gh pr view "$PR" -R "$REPO" --json headRefOid --jq .headRefOid)
branch=$(field .headRefName)

# 6. Record the approval on the exact commit, as the required factory/review status.
gh api "repos/$REPO/statuses/$sha" -f state=success -f context=factory/review \
  -f description="Approved by the factory reviewer; passed the auto-merge policy" >/dev/null

# 7. Pushes made with GITHUB_TOKEN do not start other workflows. If no CI run
#    exists for this commit yet, start one.
runs=$(gh api "repos/$REPO/commits/$sha/check-runs?check_name=checks" --jq .total_count)
if [ "$runs" -eq 0 ]; then
  sleep 20  # a push from a user token starts CI by itself; give it a moment
  runs=$(gh api "repos/$REPO/commits/$sha/check-runs?check_name=checks" --jq .total_count)
  [ "$runs" -gt 0 ] || gh workflow run ci.yml -R "$REPO" --ref "$branch"
fi

# 7b. PRs opened by github-actions[bot] count as outside contributors, so
#     GitHub holds their pull_request CI runs for approval ("action_required"),
#     which leaves the required `checks` unresolved. Approve those runs, but
#     only when the branch lives in this repository (never for forks).
head_repo=$(gh pr view "$PR" -R "$REPO" --json headRepositoryOwner,headRepository \
  --jq '"\(.headRepositoryOwner.login)/\(.headRepository.name)"')
if [ "$head_repo" = "$REPO" ]; then
  for id in $(gh api "repos/$REPO/actions/runs?head_sha=$sha&status=action_required" --jq '.workflow_runs[].id'); do
    if gh api -X POST "repos/$REPO/actions/runs/$id/approve" >/dev/null; then echo "automerge: approved held CI run $id"
    else echo "automerge: could not approve held CI run $id; approve it in the Actions tab" >&2; fi
  done
fi

# 8. Hand it to GitHub: merge when the required checks pass.
gh pr edit "$PR" -R "$REPO" --add-label factory:automerged --remove-label factory:needs-human >/dev/null 2>&1 ||
  gh pr edit "$PR" -R "$REPO" --add-label factory:automerged >/dev/null
#    --body replaces GitHub's default squash message, so credit the bot here too.
body='Co-authored-by: openllm-factory[bot] <41898282+github-actions[bot]@users.noreply.github.com>'
[ -z "$COAUTHOR" ] || body+=$'\n'"Co-authored-by: $COAUTHOR"
gh pr merge "$PR" -R "$REPO" --auto --squash --delete-branch --body "$body"
gh pr comment "$PR" -R "$REPO" --body "factory: approved by the factory reviewer and passed the auto-merge policy. GitHub will merge this PR when the required checks pass. To stop all auto-merging, open an issue with the \`factory:halt\` label." >/dev/null
echo "automerge: enabled for #$PR at ${sha:0:7}"
