---
displayName: Daily lint ratchet
stage: ratchet
triggers:
  - provider: schedule
    event: cron_fired
    schedule:
      cron: "41 7 * * *"
---
Fix the ESLint errors in the one file of `main` with the fewest errors, as a
single small PR. `factory/ratchet.sh` picks the file, checks the change with
code (only that file changed, its errors are gone, build and lint ratchet
pass), opens the PR, runs the reviewer, and hands an approved PR to
`factory/ci/automerge.sh`.
