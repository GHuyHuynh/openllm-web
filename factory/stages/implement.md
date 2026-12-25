Implement the triaged issue.

1. Check out the branch from a previous attempt if one exists. Otherwise
   branch from an up-to-date `main` as `feat/`, `fix/` or `chore/<issue-number>-<slug>` (the factory finds the PR by this name).
2. If the reviewer's findings are in your inputs, address every one. Add a
   note for any finding you disagree with, giving the reason.
3. Make the change. Keep the diff minimal.
4. Run `bun run build`, `bun run lint` and `bun run test`. Fix what you broke
   and re-run until all pass. Fix lint errors in the code, not with
   `eslint-disable` or `oxlint-disable` comments or changes to `bunfig.toml`.
5. If the change is visible to a user, prove it in the running app. Read
   `.agents/skills/verify-openllm-web/SKILL.md` and follow it: launch, doctor,
   drive the steps that cover the change, save proof, clean up. For a bug,
   reproduce it before you change the code. If the behaviour changed, or you
   fixed a "Known defect", update that feature file in the same PR. Never
   weaken or remove a step to make it pass, and do not edit the skill's
   `SKILL.md` or `scripts/`.
6. Commit with a conventional commit message and push the branch.
7. Open a PR against `main` with `gh pr create`, or update the existing one.
   Use the PR template from `CONTRIBUTING.md`, include `Closes #<issue>`, and
   paste the tail of the build, lint and test output. Say which app steps you drove, in which launch mode, and
   what you saw. List anything a human must
   check by hand. For real model answers, name the steps to run with
   `launch --gpu` on the maintainer's Linux computer; this runner has no GPU.

Return the branch, the PR URL, the lint, build and test results, and the app steps
you drove with their results.
