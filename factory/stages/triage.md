Triage the incoming GitHub issue on `GHuyHuynh/openllm-web`.

1. Read the issue and all of its comments with `gh issue view <number> --comments`.
2. Check for earlier factory work: an open PR that links the issue, or a
   `factory:` comment. If a PR already exists, go to `review` with its URL.
3. Find the files the change will touch. Read them. Don't guess.
4. Classify the issue as `bug`, `feature`, `chore`, `question` or `unclear`.
5. Write acceptance criteria as a short checklist that a reviewer can verify
   from the diff, `pnpm build` and `factory/ci/lint-ratchet.sh`.

Send the issue to `handoff`, not `implement`, if any of these hold:

- It needs a product or design decision that the issue doesn't make.
- It would take more than one focused PR.
- It needs a real GPU or WebGPU to verify, and there is nothing to check
  without one.

Post a comment on the issue: `factory: in progress`, followed by your
classification and acceptance criteria.
