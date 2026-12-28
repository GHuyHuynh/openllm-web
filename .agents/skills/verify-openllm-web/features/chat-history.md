# Chat history

Every chat is listed in the sidebar, newest first and grouped by date. A user can reopen, rename or delete a chat, or delete all of them. The browser tab shows the open chat's title.

## Sub-features

- `history-list` lists chats, or an empty message when there are none.
- `history-open` opens a chat with its messages.
- `history-rename` changes a chat's title in the sidebar and the tab.
- `history-delete` deletes one chat after confirmation.
- `history-delete-all` deletes every chat after confirmation.

## How to get to it (user POV)

- Choose the sidebar toggle at the top left or press Ctrl+B (Command+B on macOS).
- Choose a chat to open it, or go to its `/chat/<id>` URL.
- Hover a chat and choose the `...` button for `Rename` and `Delete`.
- Choose `Delete All` at the bottom of the sidebar.

## Driving it with verify.mjs

Preconditions: start with an empty database for the first step, then create two chats as in [Send a message](./send-message.md), using `New` between them.

After a reload, reopen the desktop sidebar. Before clicking a chat's **More** button, wait until the sidebar has stopped sliding and the button's center is clickable, not just present in the DOM. For the first chat used in **Rename**, run:

```bash
$V ab wait --fn '(() => {
  const button = document.querySelector("li:has(a[href^=\"/chat/\"]) button");
  if (!button) return false;
  const { x, y, width, height } = button.getBoundingClientRect();
  const hit = document.elementFromPoint(x + width / 2, y + height / 2);
  return button.contains(hit) && !button.closest("[data-slot=sidebar-container]")
    ?.getAnimations().some(animation => animation.playState === "running");
})()'
```

- **Empty list.** Run `$V ab click '[data-testid=sidebar-toggle-button]'`. The sidebar reads `Your conversations will appear here once you start chatting!` Run `$V ab press Control+b` (Meta+B on macOS) to close it, then again to reopen it. Check the empty message is visible again.
- **List.** With two chats, `$V ab get count 'a[href^="/chat/"]'` prints `2`, under the heading `Today`.
- **Desktop sidebar keyboard focus.** With a saved chat, open `/` at 1280×800 with the sidebar closed. Tab reaches the visible sidebar toggle without visiting sidebar controls. Activate the toggle with Enter, then use Shift+Tab to reach `Delete All`, the saved chat's `More` button and chat link, the new-chat button, and the `OpenLLM` link. Tab back to the toggle and close the sidebar with Enter. Tab and Shift+Tab skip the closed sidebar, including its saved-chat controls, and the toggle still works. Save focus proof before opening, while open, and after closing.
- **Open.** Run `$V ab find nth 1 'a[href^="/chat/"]' click`. The URL and messages change to the older chat. Reload; they stay.
- **Rename.** Run `$V ab find first 'li:has(a[href^="/chat/"]) button' click`, `$V ab find role menuitem click --name Rename`, `$V ab fill 'input[placeholder=Untitled]' 'Renamed chat'`, `$V ab press Enter`. The sidebar shows `Renamed chat`. Open that chat; the tab title becomes `Renamed chat · OpenLLM`. Reload; both stay, and `$V db` has the new title.
- **Cancel a delete.** Open the same menu, run `$V ab find role menuitem click --name Delete`, and wait for `[role=alertdialog]`. The dialog says it will permanently delete the selected chat from this browser. Run `$V ab find role button click --name Cancel`. The count is unchanged and `$V db` still has both chats and their messages.
- **Delete.** Repeat, but choose `Continue`. `Chat deleted successfully` appears and the count drops by one. If the deleted chat was open, the app returns to `/`. Reload and check that the other chat and its messages remain and `$V db` has no messages with the deleted `chatId`.
- **Delete while a reply is pending.** In a fresh `$V launch --webgpu` session, send a first message and wait for `Hmm...`. Open the sidebar and delete the new `Untitled` chat. Capture proof before deletion and after reloading `/`; the chat and its user message are gone, and no assistant message is saved for that chat. With `$V launch --gpu`, also check that a reply that was already streaming does not reappear after deletion.
- **Delete all.** Run `$V ab find role button click --name "Delete All"` and wait for `[role=alertdialog]`. The dialog says it will permanently delete all chat history from this browser. Choose `Cancel` and verify the remaining chat and its messages are unchanged. Open the dialog again, then run `$V ab click '[role=alertdialog] button:last-child'`. Wait for the page to return to `/` with the sidebar collapsed, then reopen the sidebar and verify the empty message. `$V db` has no chats or messages.
- **Proof.** Run `$V proof chat-history/listed`, `chat-history/renamed` and `chat-history/deleted`.

## Gotchas

- The page reloads after `Delete All`, so its success toast can vanish. Assert the empty sidebar and the database instead.
- Two buttons are named `Delete All` while the dialog is open. Scope the click to `[role=alertdialog]`.
- Leaving the rename box saves the text, the same as Enter. There is no cancel.
- Both confirmations refer to this browser because chats are stored and deleted locally.
- The `Yesterday` and older groups need chats with old dates. No user action creates them in one run, so report them as not reached.
