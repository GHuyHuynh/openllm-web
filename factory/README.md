# openllm-web software factory

A basic [Open Factory Spec](https://github.com/warpdotdev/open-factory-spec) v0.2.0 factory for this repository. Every worker runs on the pi coding agent harness (`@earendil-works/pi-coding-agent@1.10.0`), signed in to a ChatGPT subscription and using `openai/gpt-6.2-sol`, the same setup as the maintainer's local pi.

## Flow

```text
issue labelled `factory`
  → triage    (foreman)      classify, write acceptance criteria, go / no-go
  → implement (implementer)  branch, change, build + lint, prove it in the app, open PR
  → review    (reviewer)     cold review, re-run the checks, drive the app, verdict
      ↺ back to implement on changes_requested (3 implement attempts max)
      on approve: factory/ci/automerge.sh → GitHub auto-merge, or a human
  → handoff   (foreman)      comment on the issue

daily 07:41 UTC
  → ratchet   (implementer)  if main has lint errors, fix one file → PR → review → automerge.sh

Mondays 09:23 UTC
  → maintain  (implementer)  audit the verification skill → PR if needed → review → automerge.sh
```

The factory never pushes to `main`. It merges only through GitHub auto-merge, and only when the rules below allow it.

## Auto-merge

An agent's "approve" is not enough to merge. Three gates must all pass:

1. **Factory review.** The reviewer worker approves the PR, reading it cold.
2. **Policy, decided by code** (`ci/automerge.sh`). The PR must:
   - be under 500 changed lines;
   - not touch `.github/`, `factory/`, dependencies, or build, deploy, lint or TS config, `.gitignore` (`bun lint` skips what it lists), or agent skills (`.agents/`, except the feature map in `verify-openllm-web/features/`);
   - change no Dexie migration (`.version(`, `.stores(`, `.upgrade(`) and add no `oxlint-disable`, `eslint-disable` or `@ts-*` suppressions;
   - fit the limit of 3 auto-merges per 24 hours;
   - not be blocked by the kill switch (an open issue labelled `factory:halt`).

   If the PR passes, the script sets the `factory/review` commit status, labels the PR `factory:automerged` and runs `gh pr merge --auto --squash`. The squash commit credits the maintainer as co-author (`FACTORY_COAUTHOR`). Otherwise it comments why and adds `factory:needs-human`.
3. **Required CI** (`.github/workflows/ci.yml`, job `checks`): `bun run build` and `bun run lint` ([`bun lint`](https://bun.com/docs/lint), rules in `bunfig.toml`). Both must pass with zero errors.

The "Protect main" ruleset requires both `checks` and `factory/review`, so GitHub won't merge until both are green. Admins can still bypass it. `.github/workflows/factory-guard.yml` opens a `factory:halt` issue when a production deploy on Vercel fails. Close that issue to resume auto-merging.

The **lint ratchet** (`ratchet.sh`) runs daily. CI keeps `main` at zero lint errors, so it normally finds nothing and stops. It has work after an admin bypasses CI, or when a Bun upgrade finds more. Then it picks the file on `main` with the fewest errors and has the implementer fix only that file, with no suppressions. Code then checks that only that file changed, its errors are at 0, and the build and ratchet pass. Then it opens a `factory:ratchet` PR, which goes through the same three gates. If the agent can't fix a file, the script opens a `lint ratchet: <file>` issue and moves on to another file the next day.

## Proof in the running app

A passing build doesn't show that a feature works, so user-visible changes are also driven in a real browser with the [`verify-openllm-web`](../.agents/skills/verify-openllm-web/SKILL.md) skill:

- **Triage** names the feature file that covers the issue.
- **Implement** reproduces a bug first, proves the fix, and updates the feature map in the same PR.
- **Review** drives the same steps again on its own, and rejects map edits that weaken a step.

`lib.sh` stops any app instance a stage leaves behind and moves its screenshots and database dumps to `proof/` in the stage logs, which the Actions run uploads. GitHub runners have no GPU, so nothing here proves a model answer. Check those on the maintainer's Linux computer, which has one, with the skill's `launch --gpu`.

The **weekly audit** (`maintain.sh`) follows [`maintain-verification-skill`](../.agents/skills/maintain-verification-skill/SKILL.md) to keep that map true. Code checks that only the verification skill changed and that its helper still launches the app, then opens at most one `factory:maintain` PR. Corrections to the map can auto-merge; changes to `SKILL.md` or the helper wait for a human. App bugs it finds become `bug` issues; add the `factory` label to have one fixed.

## Layout

| Path | Purpose |
| --- | --- |
| `factory.yaml` | Repo, secrets, pi harness defaults, blueprint |
| `workers/{foreman,implementer,reviewer}/worker.md` | Worker prompts |
| `stages/*.md` | Per-stage instructions |
| `runners/linux-node.yaml` | Node 22 (for pi) + Bun + gh + Chrome + agent-browser + pi sandbox |
| `automations/issue-intake/` | Trigger: GitHub `issue_labeled` with `factory` |
| `automations/lint-ratchet/` | Trigger: daily cron, enters the `ratchet` stage |
| `automations/verify-maintenance/` | Trigger: weekly cron, enters the `maintain` stage |
| `run-local.sh`, `review-pr.sh`, `ratchet.sh`, `maintain.sh`, `lib.sh` | The blueprint driver: issue lane, review-an-existing-PR lane, lint ratchet lane, verification skill audit lane |
| `ci/automerge.sh`, `ci/lint-ratchet.sh` | Auto-merge policy, "no file got worse" check for the ratchet lane |
| `ci/cleanup-branches.sh` | Deletes the branches of auto-merged PRs (runs with the 30-minute sweep) |
| `scorers/implement-quality/` | LLM judge for the implement stage |

## How it runs

Fully automatic, on GitHub Actions (`.github/workflows/factory.yml`). Issue labels are the queue:

| Label | Meaning |
| --- | --- |
| `factory` | Queued. A maintainer adds it (only triage+ users can label issues). |
| `factory:running` | A run is working on it. |
| `factory:done` | The reviewer approved a PR. It auto-merges, or waits for a human (see its comment). |
| `factory:needs-human` | The factory stopped and commented why. Answer, then re-add `factory`. |

- Adding `factory` starts a run. A cron every 30 minutes sweeps up anything missed, and a finished run starts the next queued issue.
- Runs go one at a time, because they share one pi login.
- Each run uploads its stage logs as an artifact on the Actions run.
- To review an existing PR and auto-merge it if allowed, run the `factory` workflow by hand with `pr` set, or locally run `factory/review-pr.sh <pr>`. To run the ratchet now, set `ratchet`; to audit the verification skill now, set `maintain`.

### The pi login

The factory has its own pi login to the ChatGPT subscription, separate from anyone's `~/.pi`. Access tokens last about an hour and every refresh rotates the refresh token, so:

- `PI_AUTH_JSON` (secret) holds the factory's `auth.json`, and `PI_DEVICE_ID` (variable) holds its pi device ID.
- After every run, `factory/ci/pi-login.sh save` writes the refreshed login back to `PI_AUTH_JSON` using `FACTORY_SECRETS_TOKEN`, a fine-grained PAT with only *Secrets: read and write* on this repo.
- A daily keepalive job refreshes the login even when no issues are queued.

If the login ever breaks (expired PAT, revoked session), runs fail at "Restore the factory's pi login" and the issue gets `factory:needs-human`. Re-run the wizard to fix it.

## Setup (once)

```bash
factory/setup-wizard.sh
```

The wizard walks through the factory's pi login, the PAT, the Actions permission to open PRs, and the labels, and can file the sample issue (`samples/issue-tab-title.md`) to start the first run. The workflow must be merged to `main` before issue events trigger it.

## Running it by hand (debugging)

`run-local.sh <issue-number>` runs the same blueprint on your machine with your own pi login, in a separate git worktree (`../openllm-web-factory/issue-<n>`). Its GitHub actions are real (comments, branch, PR, auto-merge), and it uses your `gh` login. `review-pr.sh <pr>` (review, fix findings, up to 3 rounds, then auto-merge if allowed) `ratchet.sh` and `maintain.sh` work the same way. Driving the app needs Chrome and `agent-browser` on your `PATH`. Set `PI_MODEL` to try another model, for example `PI_MODEL=openai/gpt-6.3-astra`.
