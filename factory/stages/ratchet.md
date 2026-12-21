Lint ratchet: fix every ESLint error in the one target file in your inputs.
The branch is already checked out.

1. Run `pnpm exec eslint --fix <file>`, then `pnpm exec eslint <file>`.
2. Fix the remaining errors by hand with real code changes. Do not add
   `eslint-disable` comments, `@ts-ignore`, `@ts-expect-error` or `any`, and
   do not change `eslint.config.js`.
3. Keep behaviour exactly the same. This is a refactor, not a feature.
4. Change only the target file. If an error can only be fixed by changing
   another file (for example `react-refresh/only-export-components`, which
   needs an export moved), stop and return `NEXT: handoff` with the reason.
5. Run `pnpm build` and run `git checkout index.html` afterwards.

Do not commit, push or open a PR; the ratchet script checks your change and
does that.

Return the errors you fixed and how.
