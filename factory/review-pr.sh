#!/usr/bin/env bash
# Review an existing PR with the factory reviewer. On changes_requested, the
# implementer fixes the findings on the PR's branch and it is reviewed again
# (3 rounds max). On approve, factory/ci/automerge.sh decides whether GitHub
# merges it by itself.
#
# Usage: factory/review-pr.sh <pr-number>
# Exit:  0 auto-merge enabled, 3 approved but needs a human, 4 changes still requested.
set -euo pipefail
PR=${1:?usage: factory/review-pr.sh <pr-number>}
source "$(dirname "$0")/lib.sh"
MAX_ROUNDS=3
require_pi
new_worktree "pr-$PR"
URL="https://github.com/$REPO/pull/$PR"

for round in $(seq 1 $MAX_ROUNDS); do
  rc=0
  review=$(review_and_merge "$PR" "Round $round of $MAX_ROUNDS. Take the acceptance criteria from the linked issue, or from the PR description if none is linked.") || rc=$?
  printf '%s\n' "$review"
  [ "$rc" -eq 4 ] || exit "$rc"
  [ "$round" -lt "$MAX_ROUNDS" ] || break
  run_stage implementer implement high "factory-pr-$PR-implementer" "Pull request: $URL
This PR already exists. Check out its branch with \`gh pr checkout $PR\` and
address the reviewer's findings below on that branch: commit and push to it.
Do not open a new PR or branch.

Reviewer findings to address:
$review" "NEXT: review   or   NEXT: handoff" >/dev/null
  git checkout -q --detach origin/main 2>/dev/null || true
done

gh pr edit "$PR" -R "$REPO" --add-label factory:needs-human >/dev/null 2>&1 || true
gh pr comment "$PR" -R "$REPO" --body "factory: the reviewer still requests changes after $MAX_ROUNDS rounds. A human needs to take over." >/dev/null
exit 4
