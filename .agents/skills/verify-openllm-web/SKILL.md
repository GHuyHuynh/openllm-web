---
name: verify-openllm-web
description: Launch and drive the real openllm-web app (the OpenLLM browser chat UI) in an isolated browser, and capture proof of behavior. Use after changing anything under src/ or index.html, or when asked to verify, reproduce, screenshot or test chat, history, message editing, the model card, themes or pages.
---

# Verify openllm-web

OpenLLM is a single-page web app served by Vite. There is no backend: chats live in the browser's IndexedDB (`openllm-db`), and Llama 3.2 1B runs in the page on WebGPU. You drive it with `agent-browser` through one helper. Run every command from the repo root:

```bash
V=.agents/skills/verify-openllm-web/scripts/verify.mjs
```

`src/bench` (`/bench.html`) is a secondary developer surface. It is not covered here.

## Launch

Needs Bun 1.5+, `agent-browser` on `PATH`, and Chrome.

```bash
bun install --frozen-lockfile   # only if node_modules is missing
$V launch                        # no WebGPU: fast, no download
$V launch --gpu                  # real NVIDIA GPU: the model answers (not on GitHub runners)
$V launch --webgpu               # software GPU: loads the real model, too slow to answer
$V launch --touch                # no mouse, like a phone: hover styles never apply
```

Launch starts Vite on `http://127.0.0.1:5391`, waits until its dependencies have settled, opens a new browser profile, and prints `READY` once the chat input is on screen. The app creates its own database and user. There are no migrations, seed data, env vars or logins.

Choose the mode by what you must prove:

| Mode | Sending a message gives | Use for |
| --- | --- | --- |
| `launch` | A saved "Service Error" reply, because there is no GPU adapter | Everything except model output: history, editing, titles, theme, pages |
| `launch --gpu` | A real, streamed answer and a generated title | Anything about model output. Needs an NVIDIA GPU |
| `launch --webgpu` | A real model download, then a wait with no answer | Download progress, Stop before an answer |

The error reply is the app's real behavior in a browser without WebGPU. It is not a mock. It never proves that inference works. `--touch` can be added to any mode.

**Pick the mode by machine.** Run `$V launch --gpu` to find out: without a usable GPU it fails at once and says why.

- **The maintainer's Linux computer** always has an NVIDIA GPU. If your change touches model loading, streaming, titles or Stop, you must prove a real answer there with `--gpu`. Do not report it as not verified.
- **GitHub Actions runners** have no GPU. Use the other modes, report model answers as not verified, and say they need `$V launch --gpu` on the maintainer's computer. Do not try to work around it.

`--gpu` needs an NVIDIA card with its Vulkan driver, and `Xvfb`. It runs a normal Chrome window on a private virtual screen, because headless Chrome only gets a software GPU. Nothing appears on the user's desktop. The first answer takes about half a minute, most of it the model download.

`--webgpu` cannot prove an answer: the software GPU loaded the model in 6.5 minutes, then produced nothing in 9 more. Each `--gpu` or `--webgpu` run starts with an empty profile, so it downloads the model again (about 700 MB).

**Isolation.** Each run has its own server, port, profile and browser session. For a second instance, set both variables on every command: `VERIFY_RUN=second VERIFY_PORT=5392 $V launch`. Launch refuses a run name or port that is in use. Never drive port 5173: that is the user's own `bun run dev`.

## Doctor

```bash
$V doctor
```

Read-only. Exits 0 only if the server process is the one launch started, it serves this checkout, the page has rendered, and the GPU the page gets (none, software or hardware) matches the launch mode. Run it before the first drive and whenever something looks wrong. If it fails, run `cleanup`, then `launch`.

## Drive

```bash
$V ab <agent-browser arguments>  # any agent-browser command, in this run's session
$V db                            # dump chats, messages and user from IndexedDB
```

Common steps:

```bash
$V ab snapshot -i
$V ab fill '[data-testid=multimodal-input]' 'Hello'
$V ab press Enter
$V ab wait --text 'Service Error' --timeout 8000
```

Stable handles:

| Target | Handle |
| --- | --- |
| Message box, send, stop | `[data-testid=multimodal-input]`, `[data-testid=send-button]`, `[data-testid=stop-button]` |
| Jump to latest message | `[data-testid=scroll-to-bottom-button]` |
| Suggested prompts | `[data-testid=suggested-actions]` |
| Messages | `[data-testid=message-user]`, `[data-testid=message-assistant]` |
| Edit a message | `[data-testid=message-edit-button]`, `[data-testid=message-editor]`, `[data-testid=message-editor-send-button]` |
| Sidebar toggle | `[data-testid=sidebar-toggle-button]` |
| Chat rows in the sidebar | `a[href^="/chat/"]` |
| Model card | `[data-testid=model-selector]` |
| Page menu (no accessible name) | `button:has(svg.lucide-menu)` |
| New chat, theme | `find role button click --name New`, `find role button click --name "Toggle theme"` |

- Wait for text or a selector, never a fixed time. The document title updates just after navigation, so wait on it: `$V ab wait --fn 'document.title === "About · OpenLLM"'`.
- The desktop sidebar starts closed and its controls cannot be focused or clicked until you open it.
- `agent-browser` has no `:has-text()`. Use `find role ... --name`.

Read the [feature map](features/README.md), then the file for the feature you changed. Drive every entry point it lists.

## Evidence

```bash
$V proof <feature>/<step>        # for example: $V proof chat-history/renamed
```

Writes `<step>.png`, `<step>.aria.txt`, and `<step>.state.json` (URL, title, theme and full database) to `/tmp/openllm-verify-evidence/<id>/<feature>/`. Launch prints the exact directory (it follows `$TMPDIR` if set). Reusing a step name overwrites that step.

A proof must:

- Use the path a user takes: clicks, typing and URLs. Do not write to IndexedDB or localStorage, and do not call app modules from `eval`.
- Capture the state before and after the action, not only the final screen.
- Check the side effect in `state.json` as well as the screen. After a mutation, reload and look again.
- Say which mode it ran in. Only `--gpu` can prove a model answer; an error reply cannot.
- Include `$V ab errors` output. Expected: empty. In no-WebGPU mode, `$V ab console` logs `ChatSDKError detected` for each message.

## Cleanup

```bash
$V cleanup                       # stop this run's browser and server, delete its profile
```

Cleanup stops only the recorded server, this run's browser session and, after `--gpu`, its virtual screen. It keeps the evidence. Run it after failed attempts too. Never use `pkill` or `agent-browser close --all`: the user may have other servers and browsers open.

## Troubleshooting

- **`--gpu: ...` or `Chrome did not get the GPU`.** The first names what the machine lacks. If the second appears where `nvidia-smi` works, retry once, then report it. Do not fall back to `--webgpu` and call the answer verified.
- **`Port 5391 is already in use`.** Another run or program owns it. Use `VERIFY_RUN` and `VERIFY_PORT`; do not kill the owner.
- **`dependencies did not settle`.** Usually an import that does not resolve. Run `bun run build` to see the error.
