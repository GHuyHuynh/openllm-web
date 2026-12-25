Lint ratchet: fix every lint error in the one target file in your inputs.
The branch is already checked out.

1. Run `bun lint --no-script --fix <file>`, then `bun lint --no-script <file>`.
2. Fix the remaining errors by hand with real code changes. Do not add
   `oxlint-disable` or `eslint-disable` comments, `@ts-ignore`,
   `@ts-expect-error` or `any`, and do not change `bunfig.toml`.
3. Keep behaviour exactly the same. This is a refactor, not a feature.
4. Change only the target file. If an error can only be fixed by changing
   another file (for example `react/only-export-components`, which
   needs an export moved), stop and return `NEXT: handoff` with the reason.
5. Run `bun run build` and run `git checkout index.html` afterwards.

Do not commit, push or open a PR; the ratchet script checks your change and
does that.

Return the errors you fixed and how.
