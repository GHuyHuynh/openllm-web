#!/usr/bin/env bash
# Verification skill audit: compare .agents/skills/verify-openllm-web with the
# app, and ship proven corrections as at most one PR. Run weekly.
#
# Usage: factory/maintain.sh
# Exit:  0 clean, or PR auto-merge enabled, 3 needs a human,
#        4 review rejected, 5 the audit was blocked or its change failed a check.
set -euo pipefail
source "$(dirname "$0")/lib.sh"
SKILL=.agents/skills/verify-openllm-web
require_pi

# Only one maintenance PR in flight at a time.
open=$(gh pr list -R "$REPO" --state open --label factory:maintain --json number --jq '.[0].number // empty')
if [ -n "$open" ]; then echo "maintain: PR #$open is still open; skipping."; exit 0; fi

stamp=$(date -u +%Y%m%d%H%M)
new_worktree "maintain-$stamp"
branch="chore/verify-skill-$stamp"
git switch -q -C "$branch"

report=$(run_stage implementer maintain high none "Branch (already checked out): $branch" \
  "OUTCOME: clean   or   OUTCOME: changed   or   OUTCOME: blocked")
outcome=$(last_tag OUTCOME <<<"$report" || true)

# Report a failure once: reuse the open issue if there is one.
fail() {
  echo "maintain: $1" >&2
  local title="verification skill audit needs a human" n body
  body="factory: the weekly audit of \`$SKILL\` stopped: $1. The stage log is attached to the Actions run, or in \`$LOGS\` for a local run."
  n=$(gh issue list -R "$REPO" --state open --label factory:needs-human --json number,title \
    --jq "[.[] | select(.title == \"$title\")] | first | .number // empty")
  if [ -n "$n" ]; then gh issue comment "$n" -R "$REPO" --body "$body" >/dev/null
  else gh issue create -R "$REPO" --label factory:needs-human --title "$title" --body "$body" >/dev/null; fi
  exit 5
}

# Verify with code, not with the agent's report.
changed=$(git diff --name-only origin/main; git ls-files --others --exclude-standard)
others=$(grep -v "^$SKILL/" <<<"$changed" | grep -v '^$' || true)
[ -z "$others" ] || fail "it changed files outside the skill: $(paste -sd, - <<<"$others")"
case $outcome in
  clean) [ -z "$changed" ] || fail "it reported 'clean' but changed files"
         echo "maintain: clean, nothing to ship."; exit 0 ;;
  changed) [ -n "$changed" ] || fail "it reported 'changed' but changed nothing" ;;
  *) fail "outcome '${outcome:-none}'" ;;
esac
helper=$SKILL/scripts/verify.mjs
[ -x "$helper" ] || fail "$helper is missing or not executable"
smoke=0
{ "$helper" launch && "$helper" doctor; } >"$LOGS/smoke.log" 2>&1 || smoke=1
collect_proof smoke >&2
[ "$smoke" -eq 0 ] || fail "launch and doctor failed with the edited helper"
"$FACTORY/ci/lint-ratchet.sh" origin/main || fail "the lint ratchet check failed"

if [ -n "$(git status --porcelain -- "$SKILL")" ]; then
  git add -- "$SKILL"
  git commit -q -m "docs(verify): correct the verification skill"
fi
git push -q -u origin "$branch"
pr_url=$(gh pr create -R "$REPO" --base main --head "$branch" --label factory:maintain \
  --title "docs(verify): correct the verification skill" --body "$(cat <<BODY
## What

Corrects \`$SKILL\` so it matches the app. No other files change.

## Audit report

$(sed '/^OUTCOME: /d' <<<"$report")

## Checks

- The helper's \`launch\` and \`doctor\` pass
- \`factory/ci/lint-ratchet.sh\`: no file got worse

Opened by the weekly audit (\`factory/maintain.sh\`).
BODY
)")
echo "maintain: opened $pr_url"
review_and_merge "${pr_url##*/}" "This is a verification skill maintenance PR. Acceptance criteria:
- Only $SKILL changes.
- Each correction matches what the app does when you drive the changed steps.
- No step is weakened or removed to hide broken app behaviour; that belongs in Gotchas as a known defect."
