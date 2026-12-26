# Send a message

A user sends text from the home page or an open chat and gets a reply under it. The first message creates a chat, changes the URL to `/chat/<id>`, and is saved in the browser before the model loads or generates a title. Without WebGPU the reply is a red "Service Error" box.

## Sub-features

- `send-typed` sends typed text with Enter or the send button.
- `send-suggested` sends one of four suggested prompts.
- `send-query` sends the text in a `?query=` link.
- `send-follow-up` adds a second message to an open chat.
- `send-loading` shows download progress the first time the model is needed (WebGPU only).
- `send-stop` stops a reply that is loading or streaming (WebGPU only).
- `send-answer` streams a model answer and generates a chat title (`--gpu` only).
- `send-no-webgpu` explains that the browser cannot run the model.
- `send-draft` keeps unsent text across a reload.
- `send-context` shows how much of the 4,096-token context window a chat uses.

## How to get to it (user POV)

- Type in `Send a message...` and press Enter, or choose the round arrow button.
- Choose a suggested prompt on an empty chat.
- Open `/?query=<text>`.
- Open an existing chat and type there.
- In a chat with messages, choose the percentage next to the model button to open Context.

## Driving it with verify.mjs

Preconditions: `$V launch` for the basic steps, `$V launch --webgpu` for `Loading` and `Stop`, and `$V launch --gpu` for the steps marked `--gpu`. GitHub runners have no GPU, so report those steps as not verified there.

- **Typed, Enter.** Run `$V ab fill '[data-testid=multimodal-input]' 'Hello'`, `$V ab press Enter`, `$V ab wait --text 'Service Error' --timeout 8000`. The user message and a red reply appear, `$V ab get url` ends in `/chat/<uuid>`, and `$V db` has one chat, one `user` message and one `assistant` message.
- **Shift+Enter.** Fill the box, run `$V ab press Shift+Enter`. Nothing is sent and the box gains a line.
- **Follow-up, button.** In the same chat, fill the box with `  Follow-up  ` (two spaces on each side) and run `$V ab click '[data-testid=send-button]'`. `$V db` still has one chat, now with four messages, and saves the follow-up with its surrounding spaces intact.
- **Empty input.** Clear the box. `$V ab is enabled '[data-testid=send-button]'` prints `false`.
- **Whitespace-only input.** On `/` with an empty database, fill the box with three spaces. Check that `$V ab is enabled '[data-testid=send-button]'` prints `false`. Press Enter and confirm Send stays disabled, the URL stays on `/`, and `$V db` still has zero chats and messages. Repeat with a whitespace-only multiline draft (for example, `$V ab fill '[data-testid=multimodal-input]' $'  \n  '`). Repeat both drafts in an existing chat and confirm the URL and message count are unchanged. None of these attempts adds a reply or a Service Error.
- **Persistence.** Run `$V ab reload` and `$V ab wait '[data-testid=message-user]'`. All messages are still there.
- **Suggested.** Run `$V ab find role button click --name New`, `$V ab wait '[data-testid=suggested-actions]'`, then `$V ab find role button click --name "What is the Capital of Nova Scotia?"`. The full question becomes the user message in a new chat.
- **Query link.** Note the chat count in `$V db`. Run `$V ab open 'http://127.0.0.1:5391/?query=Hello%20query'` and wait for the reply. The count must rise by exactly one, with one user message.
- **Draft.** On `/`, fill the box with `my draft`, wait for `$V ab wait --fn 'localStorage.getItem("input") === JSON.stringify("my draft")'`, and reload. `$V ab get value '[data-testid=multimodal-input]'` must print `my draft`. Send the restored draft and wait for the reply. The user message shows `my draft`, the box is empty, and `$V ab wait --fn 'localStorage.getItem("input") === JSON.stringify("")'` confirms the stored draft is empty. Reload again and check that the message is still there and the box is still empty. Repeat from an existing `/chat/<id>` page.
- **Loading.** With `--webgpu`, send `Hi`. Run `$V ab wait --fn '/on your device: [1-9][0-9]*%/.test(document.body.innerText)' --timeout 24000`. The first percent can take longer than that; if it times out, run the wait again. A `Loading model on your device` notice shows a rising percentage and the chat shows `Hmm...`. Run `$V proof send-message/loading`; its database state already has one chat and the `Hi` user message.
- **Stop.** While the reply is pending, close the sidebar if it is open, choose **New** (`$V ab find role button click --name New --exact`), and wait for `$V ab wait --fn 'location.pathname === "/"'`. Save `$V proof send-message/left-chat`. Open the sidebar and reopen `Untitled` (`$V ab find role link click --name Untitled --exact`). Confirm the same URL, `Hi`, `Hmm...`, and Stop, then run `$V proof send-message/reopened-pending`. Click `[data-testid=stop-button]` and wait for `[data-testid=send-button]`. `Hmm...` disappears, and `Hi` and the `Untitled` row stay. Run `$V proof send-message/stopped`, then `$V ab reload` and `$V ab wait '[data-testid=message-user]'`. Save `$V proof send-message/reloaded`; `Hi` and `Untitled` must still be there, with no assistant message on screen or in the database. Send and stop a follow-up in that chat. Reload and verify exactly two user messages in the same chat, with no assistant reply, on screen and in `$V db`. The model download may continue after Stop.
- **Answer and title (`--gpu`).** Send `What is the capital of Nova Scotia?` and wait with `$V ab wait --fn '!document.querySelector("[data-testid=stop-button]") && !document.title.startsWith("New chat")' --timeout 24000`. The model downloads first, so run the wait again if it times out. The reply names Halifax and the tab shows a generated title. Run `$V proof send-message/answered`, reload, and verify the reply and title persist.
- **Background completion (`--gpu`).** While a reply is pending, choose New and reopen the saved chat before it finishes. Verify the reply finishes and appears in the reopened chat without reloading, then verify it is still there after reload.
- **Stop during streaming (`--gpu`).** Let some text arrive, then press Stop. No more tokens should appear, the composer should return to ready, and the text already shown should survive reload.
- **Stop a queued send (`--gpu`).** While one chat is streaming a long reply, choose New, send in the new chat, and press Stop while it waits. Reopen the first chat once it finishes: its answer should be complete, and the stopped chat should have no assistant reply. Send a follow-up in the stopped chat and verify it starts replying without waiting for the stopped send.
- **Context estimates and persistence.** With plain `$V launch`, confirm `[data-testid=context-selector]` is absent on an empty chat, even after filling the composer. Send a message and wait for `Service Error`. Open Context: the button's accessible name includes usage, token counts and percentages have `~`, and exactly three rows (Your messages, Model replies, Free space) match the bar and add up to 4,096 tokens. Reload and check the same count. Type another draft without sending it and check that usage does not change.
- **Context across chats and edits.** Create a second chat with a different length message and reopen each chat from the sidebar. Check each has its own count, then [edit and send](./message-actions.md) a message. Check the count changes after the edit is sent and agrees with the saved conversation after reload.
- **Context warning and cap.** In a fresh no-WebGPU chat, fill the composer with `$(printf '%0.sword ' {1..2700})` and send. Open Context once the error notice clears. Usage is between 80% and 100% and the panel says `This chat is almost full. Start a new chat for best results.` Paste another `$(printf '%0.sword ' {1..1000})` and confirm the draft leaves the badge unchanged; send it and check `~100%`, a full bar and `~0` free space. The total and row counts still show the actual estimates (not clipped to 4,096). Check that each row percentage equals its displayed token count divided by 4,096 and rounded to one decimal place (for example, `~4,625` user tokens must show `~112.9%`), not divided by the chat total. Only the badge, used percentage above the bar, and bar are capped; there is no extra overflow readout. Reload and confirm the same result.
- **Context on keyboard, touch, and themes.** Tab to the percentage and open it with Enter. In `$V ab snapshot`, look for a dialog named `Context`, not a menu, with the breakdown readable inside. Close it with Escape; focus returns to the button. Capture the panel in light and dark themes. In a `--touch` run at 320px wide (`$V ab set viewport 320 760`), first check that the empty chat has no Context badge and **New** shows the word `New` next to the plus, not just the icon. Save `$V proof send-message/empty-phone`. Send a message: the header compacts to fit the badge and the plus button is still named `New`. Tap the badge, check every row fits, and tap outside to close it. Tap **New** and confirm the empty layout and visible `New` label return.
- **Context when loaded.** With `--webgpu`, send `Hi`. Capture the estimate while the model is loading and Stop during download, before any output. The download may continue. After it finishes, wait for the `~` to disappear from the badge and all counts and percentages in the panel. Check that `Hi` still counts, Model replies is zero, and there is no assistant message on screen or in the database. After reload, `Hi` still counts as an estimate until the model is loaded again.
- **Context after a real reply (`--gpu`).** With the model already loaded (`--gpu`), start a new chat and send a message. Open Context as soon as the sent text appears. Check that counts show `~` from submit through title generation and while the reply streams. Let the reply complete and verify Model replies, the used total, and Free space update to exact counts. Send a follow-up; check the estimate returns, then press Stop after some reply text has streamed. Verify usage counts only the retained reply text; reload and check that text is still counted.
- **Send while Context is still counting (`--gpu`).** With the model already loaded, reopen a saved chat whose Context is still estimated and send a follow-up without waiting for the `~` to disappear. Check that the reply starts normally and that exact counts appear after it finishes.
- **Proof.** Run `$V proof send-message/before` before sending and `$V proof send-message/replied` after. Save before/after Context proofs for draft, edit, switching, warning, over-limit, and Stop, plus the light, dark, and phone panels. Check the saved database state for sends, edits, and Stop.

## Gotchas

- If saving the first message fails, the app reports a save error and leaves no empty chat behind. Retry the send to create the chat.
- Until a title is generated, the sidebar shows `Untitled` and the tab shows `New chat · OpenLLM`. No title is generated in no-WebGPU mode.
- With `--webgpu`, the software GPU loads the model but does not answer in a useful time. `Hmm...` that never ends is expected there, not an app defect. Use `--gpu` for those checks.
- Without WebGPU, saved Service Error text counts under Model replies. On a narrow viewport the temporary error notice may cover the header; wait until it disappears before tapping Context.
