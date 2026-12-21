#!/usr/bin/env bash
# Run the factory blueprint for one GitHub issue on this machine, with the
# local pi login (ChatGPT subscription). Mirrors factory.yaml:
#   triage (foreman) -> implement (implementer) <-> review (reviewer) -> handoff (foreman)
#
# Usage: factory/run-local.sh <issue-number>
# Env:   PI_MODEL (default openai/gpt-6.2-sol), FACTORY_WORKDIR (default ../openllm-web-factory)
set -euo pipefail

ISSUE=${1:?usage: factory/run-local.sh <issue-number>}
FACTORY=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$FACTORY/.." && pwd)
MODEL=${PI_MODEL:-openai/gpt-6.2-sol}
WORKDIR=${FACTORY_WORKDIR:-$(dirname "$REPO")/openllm-web-factory}
WT=$WORKDIR/issue-$ISSUE
LOGS=$WT/.factory-logs
MAX_IMPLEMENT=3

pi auth check --provider "${MODEL%%/*}" >/dev/null || { echo "pi is not signed in: run 'pi auth login ${MODEL%%/*}'"; exit 1; }

# A fresh worktree per issue stands in for the disposable runner.
if [ ! -d "$WT" ]; then
  git -C "$REPO" fetch origin main
  mkdir -p "$WORKDIR"
  git -C "$REPO" worktree add --detach "$WT" origin/main
fi
mkdir -p "$LOGS"
EXCLUDE=$(git -C "$WT" rev-parse --path-format=absolute --git-path info/exclude)
mkdir -p "$(dirname "$EXCLUDE")"
grep -qx '.factory-logs/' "$EXCLUDE" 2>/dev/null || echo '.factory-logs/' >> "$EXCLUDE"
cd "$WT"
pnpm install --frozen-lockfile >/dev/null

# Commit as the factory bot unless a git identity is already configured.
if [ -z "$(git config user.name || true)" ]; then
  export GIT_AUTHOR_NAME="openllm-factory[bot]" GIT_COMMITTER_NAME="openllm-factory[bot]"
  export GIT_AUTHOR_EMAIL="41898282+github-actions[bot]@users.noreply.github.com"
  export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
fi

# Worker system prompt = body of workers/<name>/worker.md (after the frontmatter).
worker_prompt() { awk 'n>=2 {print} /^---$/ && n<2 {n++}' "$FACTORY/workers/$1/worker.md"; }

# run_stage <worker> <stage> <thinking> <session: id|none> <extra context> <final-line instruction>
run_stage() {
  local worker=$1 stage=$2 thinking=$3 session=$4 extra=$5 final=$6 log
  log="$LOGS/$(date +%H%M%S)-$stage.log"
  local session_args=(--no-session)
  [ "$session" != none ] && session_args=(--session-id "$session")
  echo "==> $stage ($worker, $MODEL, thinking=$thinking)  log: $log" >&2
  pi -p --approve --model "$MODEL" --thinking "$thinking" "${session_args[@]}" \
    --append-system-prompt "$(worker_prompt "$worker")" \
    "$(cat "$FACTORY/stages/$stage.md")

Issue: #$ISSUE on GHuyHuynh/openllm-web. Working directory: $WT
$extra

End your reply with exactly one final line: $final" | tee "$log"
}

last_tag() { grep -oE "^$1: [a-z_]+" | tail -1 | cut -d' ' -f2; }

triage=$(run_stage foreman triage medium "factory-$ISSUE-foreman" "" \
  "NEXT: implement   or   NEXT: handoff")
next=$(last_tag NEXT <<<"$triage")
summary="Triage result:
$triage"

if [ "$next" = implement ]; then
  findings=""
  for attempt in $(seq 1 $MAX_IMPLEMENT); do
    impl=$(run_stage implementer implement high "factory-$ISSUE-implementer" \
      "Attempt $attempt of $MAX_IMPLEMENT.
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

    # The reviewer reads the PR cold: no session carried over between reviews.
    review=$(run_stage reviewer review medium none \
      "Acceptance criteria and context from triage:
$triage

Implementer's report (find the PR URL here):
$impl" \
      "VERDICT: approve   or   VERDICT: changes_requested")
    summary="$summary

Review $attempt:
$review"
    [ "$(last_tag VERDICT <<<"$review")" = approve ] && break
    findings=$review
  done
fi

run_stage foreman handoff medium "factory-$ISSUE-foreman" "What happened in this run:
$summary" "DONE" >/dev/null
echo "Factory run for #$ISSUE finished. Logs: $LOGS"
