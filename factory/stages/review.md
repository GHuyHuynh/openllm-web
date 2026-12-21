Review the pull request in your inputs.

1. `gh pr checkout <url>`, then read `gh pr diff` and the linked issue.
2. Run `pnpm install --frozen-lockfile`, `pnpm build` and
   `factory/ci/lint-ratchet.sh` (run `git checkout index.html` afterwards if
   the build left it modified).
3. Check the diff against the acceptance criteria and `CONTRIBUTING.md`.
4. Post your review on the PR with `gh pr review`: `--comment` when you
   approve, and `--request-changes` with numbered findings otherwise. If
   `gh` refuses because you are the PR's author, use `gh pr comment` with the
   same text.

Return the verdict (`approve` or `changes_requested`) and the findings.
