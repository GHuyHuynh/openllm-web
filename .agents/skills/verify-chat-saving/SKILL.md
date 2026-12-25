---
name: verify-chat-saving
description: Formally check that chats are saved correctly when the user sends, stops, edits, deletes, leaves or reopens in any order (a TLA+ model of openllm-web, checked with TLC). Use before and after changing sendMessage, stop or editMessage in src/components/core/chat.tsx, src/hooks/use-chat-session.ts, src/hooks/use-chat-messages.tsx, src/lib/db, or chat deletion, and when a message is lost, comes back, or differs after a reload.
---

# Verify chat saving

Chats live only in the browser's IndexedDB. There is no server copy, so a message that is lost here is lost for good. `ChatSaving.tla` models one chat, and TLC tries every order of steps within the bounds below.

## The promises

| Name in the model         | Promise                                                                                                        | Harm when it breaks                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `ScreenMatchesStore`      | When the chat is at rest, the screen shows exactly the messages that are saved.                                | A message the user can see is gone after a reload. |
| `EditLosesNothing`        | An edit puts the new text in the chat or leaves the chat as it was, and never deletes a message sent after it. | Messages are destroyed and nothing replaces them.  |
| `DeletedChatStaysDeleted` | Work that began before a deletion never brings the chat, or any of its messages, back.                         | A chat the user deleted reappears.                 |

Error notices do not count: a "Connection Error" is never saved, by design. A reply that the user was told could not be saved does not count either.

## Run

From the repo root:

```bash
node .agents/skills/verify-chat-saving/scripts/check.mjs                      # everything, about 30 s
node .agents/skills/verify-chat-saving/scripts/check.mjs edit-while-sending   # named runs only
```

Needs `node_modules` (`pnpm install --frozen-lockfile`) and either Java 11+ or a running Docker. The first run downloads TLC 1.7.4 and, with Docker, a Java image. Both are pinned by checksum.

| Exit code | Meaning                                                                                         |
| --------- | ----------------------------------------------------------------------------------------------- |
| 0         | Every run ended as recorded, and the model matches the code. Known bugs are still there.        |
| 1         | A run did not end as recorded: `FAIL`, `NOT FOUND`, `MISSED` or `ERROR`.                        |
| 2         | The check could not start. The message says why.                                                |
| 3         | `STALE`: covered code changed since the sync commit, so **the results are about the old code**. |

- `PASS`: the promises hold in every order within the bounds.
- `KNOWN BUG`: a bug in the current code, listed below, with its steps.
- `CAUGHT`: the code with one guard removed, and the model noticed. This shows that the check can fail.
- `FAIL`: a promise broke in a run that should pass. See "Bug or modeling error".
- `NOT FOUND`: a known bug no longer happens in the model.
- `MISSED`: a removed guard went unnoticed. The model has lost its ability to fail. Fix the model.

## Read a result

Read every result with the pstack `/statechart` skill: a violation as its shortest path in plain words, a pass as a chart of how the system moves between states. Each run leaves its model, config and full TLC log in `node_modules/.cache/verify-chat-saving/<run>/`. If `/statechart` is not installed, use the numbered steps that `check.mjs` prints. They give the same path, with the screen and the saved messages after each step.

## What is covered

Sync commit: `e54938459621bec46a8ad4af5317e6adf9612f6f`

| Code                                      | Functions                                                                                                                            | Steps in the model                                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/components/core/chat.tsx`            | `sendMessage`, `stop`, `editMessage`                                                                                                 | `UserSends` to `UserStops`, `UserEdits` to `EditSends`                                                                       |
| `src/hooks/use-chat-session.ts`           | `subscribe`, `update`, `finish`, `releaseIfIdle`, `getChatSession`, `useChatSession`                                                 | `Finish`, `Show`, `ClosePage`                                                                                                |
| `src/hooks/use-chat-messages.tsx`         | `loadChat`, `useChatMessages`                                                                                                        | `UserOpensPage`, `PageReadsMessages`, `PageShowsChat`                                                                        |
| `src/lib/db/queries.ts`                   | `saveUserMessage`, `saveMessages`, `deleteChatById`, `getMessageById`, `getMessagesByChatId`, `deleteMessagesByChatIdAfterTimestamp` | `StartRequest`, `ReplyEnds`, `UserDeletesChat`, `UserEdits`, `PageReadsMessages`, `EditListsMessages`, `EditDeletesMessages` |
| `src/lib/db/functions.ts`                 | `deleteTrailingMessages`                                                                                                             | `UserEdits` to `EditDeletesMessages`                                                                                         |
| `src/lib/error-reply.ts`                  | `toReplyFailure`                                                                                                                     | `ReplyFails`                                                                                                                 |
| `src/components/core/sidebar-history.tsx` | `handleDelete`                                                                                                                       | `UserDeletesChat`                                                                                                            |

`check.mjs` reads the sync commit and this table. It compares each function with its version at the sync commit, ignoring comments and formatting, and includes uncommitted changes. It also reports any other file under `src/` that starts to touch saved chats or sessions.

**Bounds.** One chat. Up to 3 sends without edits, or 2 sends and 1 edit. Up to 1 deletion. Up to 2 returns to the page. The exact numbers are in `RUNS` in `scripts/check.mjs`.

**Assumptions.**

- Each `db.transaction` or single Dexie call takes effect whole, in the order the calls were made. IndexedDB promises this for overlapping transactions.
- The clock moves forward, so `createdAt` order is the order of saving.
- After a deletion from the sidebar, the page moves to `/` before the user does anything else.
- The buttons are enabled as `multimodal-input.tsx` has them: Send only when the status is `ready`, Stop only when it is not.

**Not covered.** The text of messages, titles and renames, "Delete all", chat history paging, two tabs writing to one chat, the WebLLM queue in `webllm-transport.ts` (see `tests/webllm-transport.test.mjs`), and whether a request ever finishes. A pass is about the model within these bounds, not about the whole app.

## Known bugs

All are in the code at the sync commit. Do not weaken a promise to hide one.

| Run                      | What happens                                                                                                                                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `edit-while-sending`     | `editMessage` checks the status, then waits for `deleteTrailingMessages` without claiming `session.request`. A message sent in that gap is deleted by the edit, or it takes the slot and `sendMessage` drops the edit in silence. |
| `edit-refused-write`     | The edit deletes the old messages in one transaction and saves the new one in another. If storage refuses the second, both are gone.                                                                                              |
| `edit-tab-closes`        | The same gap, when the tab closes in it.                                                                                                                                                                                          |
| `edit-deleted-chat`      | The same gap, when the chat is deleted in it: `saveUserMessage` creates the chat again.                                                                                                                                           |
| `reopen-deleted-chat`    | A request that waits for the model to load keeps the session alive after its chat is deleted. Back shows the deleted messages, and the next send creates the chat again with only the new message.                                |
| `other-tab-deleted-chat` | The same result, when another tab deletes the open chat.                                                                                                                                                                          |
| `stop-refused-write`     | The user presses Stop, then storage refuses the partial reply. `if (signal.aborted) return` in the catch block skips the error, so the reply stays on screen but is not saved.                                                    |

The variants `fix-atomic-edit`, `fix-refuse-deleted-chat` and `fix-report-after-stop` in the model are one possible fix for each cause. `all-bugs-fixed` shows that together they keep every promise.

## After a change

1. Run the check. Exit 0 means that no covered function changed: you are done.
2. On `STALE`, read the change: `git diff e54938459621bec46a8ad4af5317e6adf9612f6f -- <file>` for each file listed.
3. Find the step for each changed function in the table above, and update `ChatSaving.tla` from the code, before you look at any result. Code between two `await`s is one step. Starting a transaction and getting its result are two steps. If the change has no effect on the model (a new log line, a toast text), leave the model alone.
4. Run the check again. The exit code stays 3 until step 6, so read the verdict of each run.
5. A `FAIL` is a bug or a modeling error: see below. `NOT FOUND` means that your change fixed a known bug: change that run to `expect: 'pass'` in `RUNS`, drop its `fails`, and remove its row above. If you removed or replaced a guard on purpose, replace its `break-` run with one that removes the new guard, and see it `CAUGHT`.
6. Only when you have confirmed that the model describes the code at a new commit, put that commit's full hash in "Sync commit" and in step 2, and run once more. It must exit 0. The hash must be of a commit that contains the change, so commit the code first.

If a change alters what the app promises, change the promise here and in the model, and say what shows that the change is intended. If the model needs a larger rework, use `/maintain-formal-verification-skill`.

## Bug or modeling error

Walk the printed steps through the code, one at a time.

- **A step cannot happen in the code**, for example a button is disabled then, or a check that the model lacks stops it. The model is wrong. Fix that step and name the line that rules it out.
- **Every step can happen.** It is a bug. Report the steps and the harm. Do not change the promise or the bounds to make it pass.

If you are not sure, replay it in the real app with `.agents/skills/verify-openllm-web/SKILL.md`. Click both buttons in one `$V ab eval` to hit a short gap. To hold a request in "waiting for the model", load the page with an init script that makes `navigator.gpu.requestAdapter` return a promise that stays pending. The app asks for the adapter once, at page load, so a later stub does nothing.
