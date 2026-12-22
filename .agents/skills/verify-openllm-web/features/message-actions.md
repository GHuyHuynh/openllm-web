# Work with messages

A user can edit a message they sent, which removes everything after it and asks for a new reply, and can copy any reply to the clipboard.

## Sub-features

- `edit-send` replaces a message and gets a new reply.
- `edit-cancel` closes the editor and changes nothing.
- `edit-truncate` removes all messages after the edited one.
- `copy-reply` copies a reply's text.

## How to get to it (user POV)

- Hover a sent message and choose the pencil button to its left.
- In the editor, choose `Send` or press Enter; choose `Cancel` or press Escape.
- Choose the copy button under a reply.

## Driving it with verify.mjs

Preconditions: one chat with two exchanges. Send `First question` and `Second question` as in [Send a message](./send-message.md), waiting for each reply.

- **Open the editor.** Run `$V ab hover '[data-testid=message-edit-button]'`. The pencil beside the first message fades in. Then run `$V ab find first '[data-testid=message-edit-button]' click`. The editor holds `First question`.
- **Cancel.** Run `$V ab fill '[data-testid=message-editor]' 'Discard me'` and `$V ab press Escape`. The message still reads `First question`. Repeat with `$V ab find role button click --name Cancel`.
- **Edit and send.** Open the editor again, fill `Edited question`, and run `$V ab click '[data-testid=message-editor-send-button]'`. Wait with `$V ab wait --fn 'document.querySelectorAll("[data-testid=message-user]").length === 1 && document.querySelectorAll("[data-testid=message-assistant]").length === 1'`. Only `Edited question` and one new reply remain.
- **Confirm storage.** Reload. The screen is the same, and `$V db` has exactly two messages for the chat, with no `First question` or `Second question`.
- **Copy.** Run `$V ab find first '[data-testid=message-assistant] button' click`, then `$V ab wait --text 'Copied to clipboard!' --timeout 4000`.
- **Proof.** Run `$V proof message-actions/before-edit` and `$V proof message-actions/after-edit`.

## Gotchas

- The pencil is invisible until you hover the message. It exists in the page the whole time, so a click can succeed without proving that a user could see it. Hover first and screenshot. Launch tells Chrome that a mouse is present; without that, headless Chrome never shows the pencil.
- **Known defect: no pencil on touch screens.** Under `$V launch --touch` the pencil keeps opacity 0, so a phone user cannot see it. Check with `$V ab eval 'getComputedStyle(document.querySelector("[data-testid=message-edit-button]")).opacity'`.
- The copy button has no accessible name or test id. It is the only button inside a reply.
- The toast proves that the app reported success. It does not prove the clipboard contents.
- Editing while a reply is still streaming is refused with `Wait for the current response to finish first.` To reach it, use `$V launch --webgpu`, send `Hi`, and edit it while `Hmm...` shows. Keep the message short: the loading notice covers the pencil of a longer one.
