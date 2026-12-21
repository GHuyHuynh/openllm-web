#!/usr/bin/env bash
# Run the factory blueprint for one GitHub issue with the local pi login.
# Mirrors factory.yaml:
#   triage (foreman) -> implement (implementer) <-> review (reviewer) -> handoff (foreman)
# On approve, factory/ci/automerge.sh decides whether the PR merges by itself.
#
# Usage: factory/run-local.sh <issue-number>
# Env:   PI_MODEL (default openai/gpt-6.2-sol), FACTORY_WORKDIR (default ../openllm-web-factory)
set -euo pipefail

ISSUE=${1:?usage: factory/run-local.sh <issue-number>}
source "$(dirname "$0")/lib.sh"
MAX_IMPLEMENT=3
require_pi
new_worktree "issue-$ISSUE"

triage=$(run_stage foreman triage medium "factory-$ISSUE-foreman" "Issue: #$ISSUE" \
  "NEXT: implement   or   NEXT: review   or   NEXT: handoff")
next=$(last_tag NEXT <<<"$triage")
summary="Triage result:
$triage"

# The implement <-> review loop. Triage may enter at review when a PR exists.
findings="" attempt=0
while [ "$next" = implement ] || [ "$next" = review ]; do
  if [ "$next" = implement ]; then
    attempt=$((attempt + 1))
    [ "$attempt" -le "$MAX_IMPLEMENT" ] || break
    impl=$(run_stage implementer implement high "factory-$ISSUE-implementer" \
      "Issue: #$ISSUE
Attempt $attempt of $MAX_IMPLEMENT.
Triage:
$triage
${findings:+
Reviewer findings to address:
$findings}" \
      "NEXT: review   or   NEXT: handoff")
    summary="$summary

Implement attempt $attempt:
$impl"
    [ "$(last_tag NEXT <<<"$impl")" = review ] || break
  fi

  # The PR for this issue: implement names branches <type>/<issue>-<slug>.
  pr=$(gh pr list -R "$REPO" --state open --json number,headRefName \
    --jq "[.[] | select(.headRefName | test(\"^[a-z]+/$ISSUE-\"))] | sort_by(.number) | first | .number // empty")
  if [ -z "$pr" ]; then summary="$summary

No open PR for #$ISSUE was found to review."; break; fi

  # The reviewer reads the PR cold: no session carried over between reviews.
  rc=0
  review=$(review_and_merge "$pr" "Issue: #$ISSUE
Acceptance criteria and context from triage:
$triage") || rc=$?
  summary="$summary

Review of PR #$pr:
$review"
  [ "$rc" -eq 4 ] || break
  findings=$review next=implement
done

run_stage foreman handoff medium "factory-$ISSUE-foreman" "Issue: #$ISSUE
What happened in this run:
$summary" "DONE" >/dev/null
echo "Factory run for #$ISSUE finished. Logs: $LOGS"
