# Chat history

Every chat is listed in the sidebar, newest first and grouped by date. A user can reopen, rename or delete a chat, or delete all of them. The browser tab shows the open chat's title.

## Sub-features

- `history-list` lists chats, or an empty message when there are none.
- `history-open` opens a chat with its messages.
- `history-rename` changes a chat's title in the sidebar and the tab.
- `history-delete` deletes one chat after confirmation.
- `history-delete-all` deletes every chat after confirmation.

## How to get to it (user POV)

- Choose the sidebar toggle at the top left.
- Choose a chat to open it, or go to its `/chat/<id>` URL.
- Hover a chat and choose the `...` button for `Rename` and `Delete`.
- Choose `Delete All` at the bottom of the sidebar.

## Driving it with verify.mjs

Preconditions: start with an empty database for the first step, then create two chats as in [Send a message](./send-message.md), using `New` between them. Reopen the desktop sidebar before interacting with it after a reload.

- **Empty list.** Run `$V ab click '[data-testid=sidebar-toggle-button]'`. The sidebar reads `Your conversations will appear here once you start chatting!`
- **List.** With two chats, `$V ab get count 'a[href^="/chat/"]'` prints `2`, under the heading `Today`.
- **Open.** Run `$V ab find nth 1 'a[href^="/chat/"]' click`. The URL and messages change to the older chat. Reload; they stay.
- **Rename.** Run `$V ab find first 'li:has(a[href^="/chat/"]) button' click`, `$V ab find role menuitem click --name Rename`, `$V ab fill 'input[placeholder=Untitled]' 'Renamed chat'`, `$V ab press Enter`. The sidebar shows `Renamed chat`. Open that chat; the tab title becomes `Renamed chat · OpenLLM`. Reload; both stay, and `$V db` has the new title.
- **Cancel a delete.** Open the same menu, run `$V ab find role menuitem click --name Delete`, wait for `[role=alertdialog]`, then `$V ab find role button click --name Cancel`. The count is unchanged.
- **Delete.** Repeat, but choose `Continue`. `Chat deleted successfully` appears, the count drops by one, and `$V db` has no messages with that `chatId`. If the deleted chat was open, the app returns to `/`.
- **Delete while a reply is pending.** In a fresh `$V launch --webgpu` session, send a first message and wait for `Hmm...`. Open the sidebar and delete the new `Untitled` chat. Capture proof before deletion and after reloading `/`; the chat and its user message are gone, and no assistant message is saved for that chat. With `$V launch --gpu`, also check that a reply that was already streaming does not reappear after deletion.
- **Delete all.** Run `$V ab find role button click --name "Delete All"`, wait for `[role=alertdialog]`, then `$V ab click '[role=alertdialog] button:last-child'`. Wait for the page to return to `/` with the sidebar collapsed, then reopen the sidebar and verify the empty message. `$V db` has no chats or messages.
- **Proof.** Run `$V proof chat-history/listed`, `chat-history/renamed` and `chat-history/deleted`.

## Gotchas

- The page reloads after `Delete All`, so its success toast can vanish. Assert the empty sidebar and the database instead.
- Two buttons are named `Delete All` while the dialog is open. Scope the click to `[role=alertdialog]`.
- Leaving the rename box saves the text, the same as Enter. There is no cancel.
- The dialogs say data is removed "from our servers". There are no servers; that is only wording.
- The `Yesterday` and older groups need chats with old dates. No user action creates them in one run, so report them as not reached.
