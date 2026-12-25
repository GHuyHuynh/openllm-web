Review the pull request in your inputs.

1. `gh pr checkout <url>`, then read `gh pr diff` and the linked issue.
2. Run `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm lint`
   and `node --test tests/` (run `git checkout index.html` afterwards if
   the build left it modified).
3. Check the diff against the acceptance criteria and `CONTRIBUTING.md`.
4. If the change is visible to a user, drive it yourself in the running app
   with `.agents/skills/verify-openllm-web/SKILL.md`: launch, doctor, the steps
   that cover the change, proof, cleanup. Do not rely on the implementer's
   claims. A step that fails because of this PR is a finding. So is an edit to
   the feature map that weakens a step or does not match what you saw. A known
   defect that the issue does not cover is not a finding. If the app cannot be
   driven here, say why.
5. Post your review on the PR with `gh pr review`: `--comment` when you
   approve, and `--request-changes` with numbered findings otherwise. If
   `gh` refuses because you are the PR's author, use `gh pr comment` with the
   same text. Include the app steps you drove and what you saw.

Return the verdict (`approve` or `changes_requested`) and the findings.
