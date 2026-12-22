# Send a message

A user sends text from the home page or an open chat and gets a reply under it. The first message creates a chat, changes the URL to `/chat/<id>`, and saves everything in the browser. Without WebGPU the reply is a red "Service Error" box.

## Sub-features

- `send-typed` sends typed text with Enter or the send button.
- `send-suggested` sends one of four suggested prompts.
- `send-query` sends the text in a `?query=` link.
- `send-follow-up` adds a second message to an open chat.
- `send-loading` shows download progress the first time the model is needed (WebGPU only).
- `send-stop` stops a reply that is loading or streaming (WebGPU only).
- `send-answer` streams a model answer and generates a chat title (hardware GPU only).
- `send-no-webgpu` explains that the browser cannot run the model.
- `send-draft` keeps unsent text across a reload.

## How to get to it (user POV)

- Type in `Send a message...` and press Enter, or choose the round arrow button.
- Choose a suggested prompt on an empty chat.
- Open `/?query=<text>`.
- Open an existing chat and type there.

## Driving it with verify.mjs

Preconditions: `$V launch` for all steps except `Loading` and `Stop`, which need `$V launch --webgpu`.

- **Typed, Enter.** Run `$V ab fill '[data-testid=multimodal-input]' 'Hello'`, `$V ab press Enter`, `$V ab wait --text 'Service Error' --timeout 8000`. The user message and a red reply appear, `$V ab get url` ends in `/chat/<uuid>`, and `$V db` has one chat, one `user` message and one `assistant` message.
- **Shift+Enter.** Fill the box, run `$V ab press Shift+Enter`. Nothing is sent and the box gains a line.
- **Follow-up, button.** In the same chat, fill the box and run `$V ab click '[data-testid=send-button]'`. `$V db` still has one chat, now with four messages.
- **Empty input.** Clear the box. `$V ab is enabled '[data-testid=send-button]'` prints `false`.
- **Persistence.** Run `$V ab reload` and `$V ab wait '[data-testid=message-user]'`. All messages are still there.
- **Suggested.** Run `$V ab find role button click --name New`, `$V ab wait '[data-testid=suggested-actions]'`, then `$V ab find role button click --name "What is the Capital of Nova Scotia?"`. The full question becomes the user message in a new chat.
- **Query link.** Note the chat count in `$V db`. Run `$V ab open 'http://127.0.0.1:5391/?query=Hello%20query'` and wait for the reply. The count must rise by exactly one, with one user message.
- **Draft.** On `/`, fill the box, wait for `$V ab wait --fn 'localStorage.getItem("input")?.includes("draft")'` (use a text containing `draft`), and reload. `$V ab get value '[data-testid=multimodal-input]'` must print the text. Repeat on a `/chat/<id>` page.
- **Loading.** With `--webgpu`, send `Hi`. Run `$V ab wait --fn '/on your device: [1-9][0-9]*%/.test(document.body.innerText)' --timeout 24000`. The first percent can take longer than that; if it times out, run the wait again. A `Loading model on your device` notice shows a rising percentage and the chat shows `Hmm...`. Run `$V proof send-message/loading`.
- **Stop.** While it loads, run `$V ab click '[data-testid=stop-button]'`, then `$V ab wait '[data-testid=send-button]'`. `Hmm...` disappears and the message stays. Run `$V ab reload`; the message must still be there.
- **Answer.** Not reachable with this helper. Report `send-answer`, and Stop during streaming, as not verified.
- **Proof.** Run `$V proof send-message/before` before sending and `$V proof send-message/replied` after.

## Gotchas

- **Known defect: `send-query` fails.** One visit to `/?query=` creates two chats in a production build, and two chats with four user messages on the dev server.
- **Known defect: `send-draft` fails on `/`.** The draft is lost on reload there. It survives on `/chat/<id>`.
- **Known defect: `send-stop` loses the first message.** If you stop a new chat before the title is generated, nothing is saved. `$V db` has no chat, and after a reload the message is gone. The model download keeps going after Stop.
- The URL changes and the message appears before anything is saved. Wait for the reply before you read `$V db`.
- In no-WebGPU mode the chat has no title. The sidebar shows `Untitled` and the tab shows `New chat · OpenLLM`.
- The software GPU loads the model but does not answer in a useful time. `Hmm...` that never ends is expected there, not an app defect.
