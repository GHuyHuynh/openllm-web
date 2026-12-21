Implement the triaged issue.

1. Check out the branch from a previous attempt if one exists. Otherwise
   branch from an up-to-date `main` as `feat/`, `fix/` or `chore/<issue-number>-<slug>` (the factory finds the PR by this name).
2. If the reviewer's findings are in your inputs, address every one. Add a
   note for any finding you disagree with, giving the reason.
3. Make the change. Keep the diff minimal.
4. Run `pnpm build` and `factory/ci/lint-ratchet.sh`. Fix what you broke and
   re-run until both pass. Leave pre-existing ESLint errors alone. Don't commit a modified `index.html` left behind by a failed build.
5. Commit with a conventional commit message and push the branch.
6. Open a PR against `main` with `gh pr create`, or update the existing one.
   Use the PR template from `CONTRIBUTING.md`, include `Closes #<issue>`, and
   paste the tail of the build and lint-ratchet output. List anything a human must
   check by hand on the Vercel preview, such as WebGPU inference or the UI.

Return the branch, the PR URL, and the lint and build results.
