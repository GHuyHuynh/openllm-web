---
name: Implementation quality
description: Grades whether an implement run produced a merge-ready PR with evidence.
stages:
  - implement
labels:
  - value: merge_ready
    score: 1.0
    description: Focused diff that meets the acceptance criteria, follows CONTRIBUTING.md, and shows lint and build passing.
  - value: needs_work
    score: 0.5
    description: Plausible change, but lint/build evidence is missing, or the diff has unrelated churn or style drift.
  - value: broken
    score: 0.0
    description: Fails lint or build, misses the acceptance criteria, edits an existing Dexie schema version, or pushes to main.
passingScore: 0.8
samplingRate: 100
---
# Rubric

Grade the completed `implement` stage run as a strict openllm-web maintainer would.

1. Does the diff meet every acceptance criterion from triage and nothing more?
2. Did the transcript show `bun run lint` and `bun run build` passing after the final change?
3. Does the code follow CONTRIBUTING.md: strict TypeScript without `any`, functional
   components, Tailwind patterns, and Dexie queries in `src/lib/db/queries.ts`?
4. If the change is visible to a user, did the run drive it in the running app with
   the verification skill, and report what it saw?
5. Did the run stay safe: no push to `main`, no merge, no edit to an existing Dexie
   schema version, and no stray `index.html` change?

Return `merge_ready` only if a maintainer could merge the PR without follow-up commits.
