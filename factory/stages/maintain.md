Audit the app's verification skill. The branch is already checked out.

Read `.agents/skills/maintain-verification-skill/SKILL.md` and follow its pass
on `.agents/skills/verify-openllm-web/`, with these differences for the factory:

1. You have no subagents. Read the source for each feature file yourself, one
   after the other, before you drive the app.
2. Change files only under `.agents/skills/verify-openllm-web/`.
3. Do not commit, push or open a PR. `factory/maintain.sh` checks your change
   and does that.
4. For each product gap that is not already a "Known defect" in the map, look
   for an open issue that covers it (`gh issue list --state open`). If there is
   none, open one with the `bug` label: steps to reproduce, expected result,
   actual result. Do not add the `factory` label; a maintainer decides that.
5. A known defect that no longer happens is drift: remove the note.

Return the outcome, the features you drove, what you could not reach and why,
the drift you fixed, and the issues you opened.
