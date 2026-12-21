#!/usr/bin/env bash
# Review an existing PR with the factory reviewer and, if approved and the
# auto-merge policy allows (factory/ci/automerge.sh), let GitHub merge it.
#
# Usage: factory/review-pr.sh <pr-number>
# Exit:  0 auto-merge enabled, 3 approved but needs a human, 4 changes requested.
set -euo pipefail
PR=${1:?usage: factory/review-pr.sh <pr-number>}
source "$(dirname "$0")/lib.sh"
require_pi
new_worktree "pr-$PR"
review_and_merge "$PR" "No triage ran for this PR: take the acceptance criteria from the linked issue, or from the PR description if none is linked."
