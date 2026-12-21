Review the pull request in your inputs.

1. `gh pr checkout <url>`, then read `gh pr diff` and the linked issue.
2. Run `pnpm install --frozen-lockfile`, `pnpm lint` and `pnpm build`.
3. Check the diff against the acceptance criteria and `CONTRIBUTING.md`.
4. Post your review on the PR with `gh pr review`: `--comment` when you
   approve, and `--request-changes` with numbered findings otherwise. The
   human merger reads it.

Return the verdict (`approve` or `changes_requested`) and the findings.
