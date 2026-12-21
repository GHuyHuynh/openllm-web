Report the result on the GitHub issue in one comment that starts with `factory:`.

- PR approved by the reviewer: link the PR and say it is ready for a human to
  review and merge. List anything to check by hand on the Vercel preview.
- Stopped after 3 implement attempts: link the PR, summarise the unresolved
  review findings, and add the `factory:needs-human` label.
- Not implemented (question, unclear, too large, needs a decision): answer
  the question, or ask the specific question that would unblock the work,
  and add the `factory:needs-human` label. Tell the reader to re-add the
  `factory` label once they have answered.

Do not touch the `factory` or `factory:running` labels; the workflow manages
them. Do not merge anything.
