Report the result on the GitHub issue in one comment that starts with `factory:`.

- PR approved and auto-merge enabled: link the PR and say GitHub merges it
  once the required checks pass. List anything to check by hand; model
  answers need `launch --gpu` on the maintainer's Linux computer.
- PR approved but the auto-merge policy refused it: link the PR, give the
  policy's reason (it is in the run summary), and say a human must merge it.
- Stopped after 3 implement attempts: link the PR, summarise the unresolved
  review findings, and add the `factory:needs-human` label.
- Not implemented (question, unclear, too large, needs a decision): answer
  the question, or ask the specific question that would unblock the work,
  and add the `factory:needs-human` label. Tell the reader to re-add the
  `factory` label once they have answered.

Do not touch the `factory` or `factory:running` labels; the workflow manages
them. Do not merge anything yourself.
