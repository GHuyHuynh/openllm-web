---
displayName: Weekly verification skill audit
stage: maintain
triggers:
  - provider: schedule
    event: cron_fired
    schedule:
      cron: "23 9 * * 1"
---
Check `.agents/skills/verify-openllm-web/` against the app, following
`.agents/skills/maintain-verification-skill/`. `factory/maintain.sh` runs the
audit, checks with code that only that skill changed and that its helper still
works, opens at most one PR, runs the reviewer, and hands an approved PR to
`factory/ci/automerge.sh`.
