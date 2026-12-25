# Work with messages

A user can edit a message they sent, which removes everything after it and asks for a new reply, and can copy any reply to the clipboard.

## Sub-features

- `edit-send` replaces a message and gets a new reply.
- `edit-cancel` closes the editor and changes nothing.
- `edit-truncate` removes all messages after the edited one.
- `copy-reply` copies a reply's text and Markdown without the internal error marker.

## How to get to it (user POV)

- On a touch screen, tap the pencil to the left of a sent message. With a mouse, hover the message to reveal the pencil, then click it. With a keyboard, Tab to the pencil to reveal it, then press Enter.
- In the editor, choose `Send` or press Enter; choose `Cancel` or press Escape.
- Choose the copy button under a reply.

## Driving it with verify.mjs

- **Open the editor on touch.** With `$V launch --touch`, send `First question` as in [Send a message](./send-message.md) and wait for the reply. Before touching the pencil, run `$V ab eval 'getComputedStyle(document.querySelector("[data-testid=message-edit-button]")).opacity'` and expect `1`. Save `message-actions/touch-pencil-visible` proof, run `$V ab tap '[data-testid=message-edit-button]'`, and confirm the editor holds `First question`. Save `message-actions/touch-editor-prefilled` proof.

For the remaining steps, use plain `$V launch`. Send `First question` and `Second question`, waiting for each reply.

- **Open the editor with a mouse.** Move the pointer away with `$V ab mouse move 0 0`. Check the first pencil's opacity as above; expect `0`. Save `message-actions/desktop-pencil-at-rest` proof. Run `$V ab hover '[data-testid=message-user]:first-of-type [data-testid=message-content]'`. Wait for the first pencil's opacity to reach `1` and save `message-actions/desktop-pencil-hovered` proof. Click it with `$V ab find first '[data-testid=message-edit-button]' click` and confirm the editor holds `First question`.
- **Open the editor with a keyboard.** With the editor closed, reload and keep the pointer away from the messages. Press Tab until the first pencil is focused (`$V ab eval 'document.activeElement === document.querySelector("[data-testid=message-edit-button]")'` returns `true`). Its opacity should be `1` without hovering. Save `message-actions/desktop-pencil-keyboard-focused` proof, press Enter, and confirm the editor holds `First question`. Save `message-actions/desktop-keyboard-editor-prefilled` proof.
- **Cancel.** Run `$V ab fill '[data-testid=message-editor]' 'Discard me'` and `$V ab press Escape`. The message still reads `First question`. Repeat with `$V ab find role button click --name Cancel`.
- **Edit and send.** Open the editor again, fill `Edited question`, and run `$V ab click '[data-testid=message-editor-send-button]'`. Wait with `$V ab wait --fn 'document.querySelectorAll("[data-testid=message-user]").length === 1 && document.querySelectorAll("[data-testid=message-assistant]").length === 1'`. Only `Edited question` and one new reply remain.
- **Confirm storage.** Reload. The screen is the same, and `$V db` has exactly two messages for the chat, with no `First question` or `Second question`.
- **Copy.** In plain `launch`, wait for `Service Error` and save `$V proof message-actions/before-copy`. Run `$V ab find first '[data-testid=message-assistant] button' click`, then `$V ab wait --text 'Copied to clipboard!' --timeout 4000`. Click `[data-testid=multimodal-input]`, paste with `$V ab press Control+v` (Command+V on macOS), and inspect with `$V ab get value '[data-testid=multimodal-input]'`. The text starts with `**Service Error**`, includes the WebGPU error and the Markdown suggestions, and contains no `[ERROR_MESSAGE]`. Save `$V proof message-actions/after-paste`.
- **Proof.** Run `$V proof message-actions/before-edit` and `$V proof message-actions/after-edit`.

## Gotchas

- A click or tap can succeed even when the pencil is invisible. Check opacity and capture proof before activating it.
- The copy button has no accessible name or test id. It is the only button inside a reply.
- The toast proves that the app reported success. It does not prove the clipboard contents.
- Editing while a reply is still streaming is refused with `Wait for the current response to finish first.` To reach it, use `$V launch --webgpu` or `--gpu`, send `Hi`, and edit it while `Hmm...` shows. Keep the message short: the loading notice covers the pencil of a longer one.
