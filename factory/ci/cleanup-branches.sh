#!/usr/bin/env bash
# cleanup-branches.sh [--dry-run]
#
# Deletes the branches of merged factory PRs (label factory:automerged).
# GitHub's "automatically delete head branches" setting does not remove them
# when github-actions[bot] completes the merge, so the sweep does it here.
#
# A branch is deleted only if it lives in this repository, still points at the
# exact commit that was merged, and no open PR uses it as head or base.
#
# Env: REPO (owner/name)
set -euo pipefail

REPO=${REPO:-GHuyHuynh/openllm-web}
DRY_RUN=${1:-}

merged=$(gh pr list -R "$REPO" --state merged --label factory:automerged --limit 100 \
  --json number,headRefName,headRefOid,isCrossRepository \
  --jq '.[] | select(.isCrossRepository | not) | [.number, .headRefName, .headRefOid] | @tsv')
[ -n "$merged" ] || { echo "cleanup: no merged factory PRs"; exit 0; }
in_use=$(gh pr list -R "$REPO" --state open --limit 1000 --json headRefName,baseRefName \
  --jq '.[] | .headRefName, .baseRefName')
branches=$(gh api --paginate "repos/$REPO/branches?per_page=100" --jq '.[] | [.name, .commit.sha] | @tsv')

while IFS=$'\t' read -r pr branch sha; do
  [ "$branch" != main ] || continue
  grep -qxF -- "$branch"$'\t'"$sha" <<<"$branches" || continue # gone, or has newer commits
  if grep -qxF -- "$branch" <<<"$in_use"; then echo "cleanup: kept $branch, an open PR uses it"; continue; fi
  if [ "$DRY_RUN" = --dry-run ]; then echo "cleanup: would delete $branch (#$pr)"; continue; fi
  if gh api -X DELETE "repos/$REPO/git/refs/heads/$branch" >/dev/null; then echo "cleanup: deleted $branch (#$pr)"
  else echo "cleanup: could not delete $branch (#$pr)" >&2; fi
done <<<"$merged"
