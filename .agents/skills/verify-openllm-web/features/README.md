# openllm-web feature map

What users can do in OpenLLM, how they reach it, and what proves it works. Drive it with the helper described in [`../SKILL.md`](../SKILL.md). Commands assume the repo root and `V=.agents/skills/verify-openllm-web/scripts/verify.mjs`.

## Baseline preconditions

- `$V doctor` exits 0.
- The viewport is 1280x800, as launch sets it, unless a step says otherwise.
- A fresh launch starts with an empty database. If you reuse a session, create any additional chats through the UI and account for the chats already saved.
- Commands use the default port. If you set `VERIFY_PORT`, change `5391` in URLs to match.

## Proof standard

- Capture the user action and the resulting state, not only the final screen.
- Use `$V proof <feature>/<step>`, with the feature's file name as `<feature>`.
- After a change to stored data, reload and confirm it from the screen and from `state.json`.
- Report which entry points you drove. One entry point does not verify another.
- Report a step you could not reach with the command you tried and the missing precondition.
- If a step fails because of a known defect listed in `Gotchas`, report it as failing.

## Feature entry contract

Each file has an H1 title, one paragraph on the user-visible behavior, and four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify.mjs`, `Gotchas`. Leave implementation details out.

## Features

- [Send a message](./send-message.md) covers every way to start a chat, the answer, stopping it, and the no-WebGPU error.
- [Work with messages](./message-actions.md) covers editing, copying replies, and copying code blocks.
- [Chat history](./chat-history.md) covers the sidebar, reopening, renaming, deleting, and tab titles.
- [Model card](./model-card.md) covers the model information menu.
- [Pages and theme](./pages-and-theme.md) covers About, Contact, not-found pages, themes, and the mobile layout.
