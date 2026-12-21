# openllm-web software factory

A basic [Open Factory Spec](https://github.com/warpdotdev/open-factory-spec) v0.2.0 factory for this repository. Every worker runs on the pi coding agent harness (`@earendil-works/pi-coding-agent@1.10.0`), signed in to a ChatGPT subscription and using `openai/gpt-6.2-sol`, the same setup as the maintainer's local pi.

## Flow

```text
issue labelled `factory`
  → triage    (foreman)      classify, write acceptance criteria, go / no-go
  → implement (implementer)  branch, change, pnpm lint + build, open PR
  → review    (reviewer)     cold review, re-run lint + build, verdict
      ↺ back to implement on changes_requested (3 implement attempts max)
  → handoff   (foreman)      comment on the issue; a human merges
```

The factory never merges a PR and never pushes to `main`.

## Layout

| Path | Purpose |
| --- | --- |
| `factory.yaml` | Repo, secrets, pi harness defaults, blueprint |
| `workers/{foreman,implementer,reviewer}/worker.md` | Worker prompts |
| `stages/*.md` | Per-stage instructions |
| `runners/linux-node.yaml` | Node 22 + pnpm + gh + pi sandbox |
| `automations/issue-intake/` | Trigger: GitHub `issue_labeled` with `factory` |
| `scorers/implement-quality/` | LLM judge for the implement stage |

## How it runs

Fully automatic, on GitHub Actions (`.github/workflows/factory.yml`). Issue labels are the queue:

| Label | Meaning |
| --- | --- |
| `factory` | Queued. A maintainer adds it (only triage+ users can label issues). |
| `factory:running` | A run is working on it. |
| `factory:done` | The reviewer approved a PR. A human merges it. |
| `factory:needs-human` | The factory stopped and commented why. Answer, then re-add `factory`. |

- Adding `factory` starts a run. A cron every 30 minutes sweeps up anything missed, and a finished run starts the next queued issue.
- Runs go one at a time, because they share one pi login.
- Each run uploads its stage logs as an artifact on the Actions run.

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

`run-local.sh <issue-number>` runs the same blueprint on your machine with your own pi login, in a separate git worktree (`../openllm-web-factory/issue-<n>`). Its GitHub actions are real (comments, branch, PR), and it never merges. Set `PI_MODEL` to try another model, for example `PI_MODEL=openai/gpt-6.3-astra`.
