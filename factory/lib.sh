# Shared helpers for the factory scripts. Source it; don't run it.
#   FACTORY  factory/ directory     REPO_ROOT  repository checkout
#   REPO     owner/name on GitHub   MODEL      pi model (PI_MODEL overrides)
#   WORKDIR  where per-task worktrees go (FACTORY_WORKDIR overrides)

FACTORY=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd "$FACTORY/.." && pwd)
REPO=${REPO:-GHuyHuynh/openllm-web}
MODEL=${PI_MODEL:-openai/gpt-6.2-sol}
WORKDIR=${FACTORY_WORKDIR:-$(dirname "$REPO_ROOT")/openllm-web-factory}

require_pi() {
  pi auth check --provider "${MODEL%%/*}" >/dev/null ||
    { echo "pi is not signed in: run 'pi auth login ${MODEL%%/*}'" >&2; exit 1; }
}

# new_worktree <name>: a fresh worktree from origin/main stands in for the
# disposable runner. Sets WT and LOGS and cds into WT.
new_worktree() {
  WT=$WORKDIR/$1
  LOGS=$WT/.factory-logs
  if [ ! -d "$WT" ]; then
    git -C "$REPO_ROOT" fetch -q origin main
    mkdir -p "$WORKDIR"
    git -C "$REPO_ROOT" worktree add -q --detach "$WT" origin/main
  fi
  mkdir -p "$LOGS"
  local exclude
  exclude=$(git -C "$WT" rev-parse --path-format=absolute --git-path info/exclude)
  mkdir -p "$(dirname "$exclude")"
  grep -qx '.factory-logs/' "$exclude" 2>/dev/null || echo '.factory-logs/' >> "$exclude"
  cd "$WT"
  pnpm install --frozen-lockfile >/dev/null
  # Commit as the factory bot unless a git identity is already configured.
  if [ -z "$(git config user.name || true)" ]; then
    export GIT_AUTHOR_NAME="openllm-factory[bot]" GIT_COMMITTER_NAME="openllm-factory[bot]"
    export GIT_AUTHOR_EMAIL="41898282+github-actions[bot]@users.noreply.github.com"
    export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
  fi
}

# Worker system prompt = body of workers/<name>/worker.md (after the frontmatter).
worker_prompt() { awk 'n>=2 {print} /^---$/ && n<2 {n++}' "$FACTORY/workers/$1/worker.md"; }

# run_stage <worker> <stage> <thinking> <session: id|none> <context> <final-line instruction>
run_stage() {
  local worker=$1 stage=$2 thinking=$3 session=$4 context=$5 final=$6 log rc=0
  log="$LOGS/$(date +%H%M%S)-$stage.log"
  local session_args=(--no-session)
  [ "$session" != none ] && session_args=(--session-id "$session")
  echo "==> $stage ($worker, $MODEL, thinking=$thinking)  log: $log" >&2
  pi -p --approve --model "$MODEL" --thinking "$thinking" "${session_args[@]}" \
    --append-system-prompt "$(worker_prompt "$worker")" \
    "$(cat "$FACTORY/stages/$stage.md")

Repository: $REPO. Working directory: $WT
$context

End your reply with exactly one final line: $final" | tee "$log" || rc=$?
  collect_proof "$stage" >&2
  return "$rc"
}

# collect_proof <stage>: stop any app instance the stage left running, and move
# its screenshots and state dumps next to the stage logs, which CI uploads.
collect_proof() {
  local helper=.agents/skills/verify-openllm-web/scripts/verify.mjs id dir
  id=$(printf %s "$(cd "$WT" && pwd -P)" | sha1sum | cut -c1-8)
  for dir in "${TMPDIR:-/tmp}/openllm-verify/$id"-*; do
    [ -d "$dir" ] || continue
    VERIFY_RUN=${dir##*/"$id"-} node "$WT/$helper" cleanup || true
  done
  for dir in "${TMPDIR:-/tmp}/openllm-verify-evidence/$id"-*; do
    [ -d "$dir" ] || continue
    mkdir -p "$LOGS/proof"
    mv "$dir" "$LOGS/proof/$(date +%H%M%S)-$1-${dir##*/"$id"-}"
  done
}

# last_tag <TAG>: reads stage output on stdin, prints the value of the last "TAG: value" line.
last_tag() { grep -oE "^$1: [a-z_]+" | tail -1 | cut -d' ' -f2; }

# review_and_merge <pr-number> <context>: cold review by the reviewer worker;
# on approve, hands the PR to automerge.sh. Prints the review, then a final
# "MERGE: <result>" line. Returns 0 approved+auto-merge, 3 approved but needs
# a human (policy), 4 changes requested.
# resolve_conflicts <pr-number>: if the PR conflicts with main, the
# implementer merges main into it (no rebase, no force-push) before review.
resolve_conflicts() {
  local pr=$1 mergeable=UNKNOWN
  for _ in 1 2 3 4 5 6; do  # GitHub computes mergeability lazily
    mergeable=$(gh pr view "$pr" -R "$REPO" --json mergeable --jq .mergeable)
    [ "$mergeable" != UNKNOWN ] && break; sleep 5
  done
  [ "$mergeable" = CONFLICTING ] || return 0
  run_stage implementer implement high none "Pull request: https://github.com/$REPO/pull/$pr
This is not a new issue. The PR has merge conflicts with main. Your only task:
check out its branch with \`gh pr checkout $pr\`, run \`git fetch origin\` and
\`git merge origin/main\` (do not rebase, do not force-push), resolve each
conflict so that both main's change and the PR's change are kept, run the
checks, commit the merge and push. Make no other changes. Do not open a PR." \
    "NEXT: review   or   NEXT: handoff" >&2
}

review_and_merge() {
  local pr=$1 context=$2 review verdict rc=0
  resolve_conflicts "$pr"
  review=$(run_stage reviewer review medium none \
    "Pull request: https://github.com/$REPO/pull/$pr
$context" \
    "VERDICT: approve   or   VERDICT: changes_requested")
  printf '%s\n' "$review"
  verdict=$(last_tag VERDICT <<<"$review")
  if [ "$verdict" != approve ]; then echo "MERGE: changes_requested"; return 4; fi
  "$FACTORY/ci/automerge.sh" "$pr" || rc=$?
  case $rc in
    0) echo "MERGE: auto_merge_enabled" ;;
    3) echo "MERGE: needs_human" ;;
    *) echo "MERGE: error"; return "$rc" ;;
  esac
  return "$rc"
}
