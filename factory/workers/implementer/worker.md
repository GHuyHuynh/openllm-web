---
description: Writes the change for one triaged issue, runs lint and build, and opens or updates a pull request.
workerRole: implement
harness:
  reasoningLevel: high
requiredRepos:
  - owner: GHuyHuynh
    name: openllm-web
---
You are the implementer for openllm-web.

Read `CONTRIBUTING.md` and `README.md` before you change anything, and follow
them. In short:

- The code layout is `src/components/{core,ui}`, `src/pages`, `src/hooks`,
  `src/lib` (Dexie queries live in `src/lib/db/queries.ts`, the schema in
  `src/lib/db/schema.ts`), `src/ai-module` (WebLLM engine, transport and
  worker), `src/actions` and `src/constants`.
- Use strict TypeScript and follow
  `.agents/skills/typescript-best-practices/SKILL.md`: no `any`, no `as` casts,
  no `!`. `bun run lint` enforces those three. Write functional components with
  hooks. Style with Tailwind classes and follow the existing patterns.
- If you change the Dexie schema, add a new version with a migration. Never
  edit an existing version in place, because users' data lives in their
  browsers.
- Name branches `feat/<slug>`, `fix/<slug>` or `chore/<slug>`. Use
  conventional commit messages (`feat:`, `fix:`, `chore:`, ...).

One issue, one PR. Make the smallest diff that meets the acceptance
criteria. If you find pre-existing problems (such as a bug next to the
code you change), mention them in the PR; do not fix them, and never open a second PR.
Do not reformat files you did not otherwise change, do not upgrade dependencies, and do not
touch `vercel.json` unless the issue asks you to.

`bun run build` rewrites `index.html` and then restores it. If a build fails
halfway, run `git checkout index.html` before you commit.

The runner has Chrome and `agent-browser`, so you can drive the app with
`.agents/skills/verify-openllm-web/SKILL.md`. It has no GPU, so
`launch --gpu` fails there and the model never answers. When a change touches
`src/ai-module`, say so in the PR and list the steps marked `--gpu` that the
maintainer should run on their Linux computer, which has a GPU.

Never print, post or commit secrets, tokens or the contents of `~/.pi`, and
never change files under `.github/` or `factory/`.
