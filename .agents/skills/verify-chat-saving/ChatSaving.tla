----------------------------- MODULE ChatSaving -----------------------------
(***************************************************************************)
(* One chat of openllm-web: what the screen shows against what IndexedDB   *)
(* holds, while the user sends, stops, edits, deletes, leaves and reopens. *)
(*                                                                         *)
(* One action = the code that runs between two awaits. An IndexedDB        *)
(* transaction takes effect in the step that starts it, because the        *)
(* browser runs overlapping transactions in the order they were created.   *)
(* Only its RESULT arrives later, in a step of its own.                    *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS
  MaxSends,      \* messages sent from the input box
  MaxEdits,      \* edits of a sent message
  MaxDeletes,    \* deletions of the chat
  MaxVisits,     \* times the chat page is opened again
  SaveCanFail,   \* a write to IndexedDB may be refused (e.g. disk quota)
  OtherTab,      \* the chat may be deleted from another tab
  TabCanClose,   \* the tab may close at any moment
  Variant        \* names of changes to the code: see scripts/check.mjs

VARIABLES
  chat,          \* the row in db.chat exists
  store,         \* rows in db.message, oldest first
  snapshot,      \* ChatSession.snapshot: <<>> or <<[messages, status]>>
  initial,       \* the initialMessages prop of Chat
  current,       \* ChatSession.request: a request number, or 0
  page,          \* the chat page: open, closed, loading or rendering
  req,           \* one record per sendMessage call
  edit,          \* one record per editMessage call
  sends, deletes, visits,
  told,          \* replies the user was told could not be saved
  editLost,      \* an edit ended with messages gone and nothing in return
  cameBack,      \* a deleted chat was written again by older work
  closed         \* the tab is closed

vars == <<chat, store, snapshot, initial, current, page, req, edit, sends,
          deletes, visits, told, editLost, cameBack, closed>>

Requests == 1..(MaxSends + MaxEdits)
Edits == 1..MaxEdits
Has(change) == change \in Variant
Outcomes == IF SaveCanFail THEN BOOLEAN ELSE {TRUE}

\* `text` is the number of the request that wrote the message, so an edited
\* message keeps its `id` and gets a new `text`.
User(id, r) == [kind |-> "user", id |-> id, text |-> r]
Reply(r) == [kind |-> "reply", id |-> r, text |-> r]
Error(r) == [kind |-> "error", id |-> r, text |-> r]

SameId(a, b) == a.kind = b.kind /\ a.id = b.id
Holds(s, m) == \E i \in 1..Len(s) : SameId(s[i], m)
Items(s) == {s[i] : i \in 1..Len(s)}
Position(s, m) == CHOOSE i \in 1..Len(s) : SameId(s[i], m)

Screen == IF snapshot = <<>> THEN initial ELSE snapshot[1].messages
Status == IF snapshot = <<>> THEN "ready" ELSE snapshot[1].status
Show(messages, status) == <<[messages |-> messages, status |-> status]>>

NoRequest == [pc |-> "unused", ok |-> TRUE, stopped |-> FALSE,
              before |-> <<>>, messages |-> <<>>]
NoEdit == [pc |-> "unused", msg |-> User(0, 0), shown |-> <<>>,
           stored |-> <<>>, trailing |-> {}, deletes |-> 0]
Editing(e) == edit[e].pc \notin {"unused", "done"}

Init ==
  /\ chat = FALSE /\ store = <<>> /\ snapshot = <<>> /\ initial = <<>>
  /\ current = 0 /\ page = "open"
  /\ req = [r \in Requests |-> NoRequest]
  /\ edit = [e \in Edits |-> NoEdit]
  /\ sends = 0 /\ deletes = 0 /\ visits = 0
  /\ told = {} /\ editLost = FALSE /\ cameBack = FALSE /\ closed = FALSE

ghosts == <<told, editLost, cameBack>>
counters == <<sends, deletes, visits>>

NextRequest == CHOOSE r \in Requests :
  req[r].pc = "unused" /\ \A q \in 1..(r - 1) : req[q].pc # "unused"

-----------------------------------------------------------------------------
(* use-chat-session.ts *)

\* finish(): only the session's own request may finish it. releaseIfIdle()
\* drops the session when no page listens.
Finish(r, messages) ==
  IF current = r \/ Has("finish-any-request")
  THEN /\ current' = 0
       /\ snapshot' = IF page = "closed" THEN <<>> ELSE Show(messages, "ready")
  ELSE UNCHANGED <<current, snapshot>>

Done(r) == req' = [req EXCEPT ![r].pc = "done"]

-----------------------------------------------------------------------------
(* chat.tsx: sendMessage *)

\* From the click to the first await. saveUserMessage() is one transaction:
\* add the chat if it is missing, then add the message.
StartRequest(r, message, history, before, writeOk, base) ==
  LET refused == Has("fix-refuse-deleted-chat") /\ ~chat /\ history # <<>>
      ok == writeOk /\ ~refused /\ ~Holds(base, message)
  IN /\ current' = r
     /\ snapshot' = Show(Append(history, message), "submitted")
     /\ chat' = (chat \/ ok)
     /\ store' = IF ok THEN Append(base, message) ELSE store
     /\ req' = [req EXCEPT ![r] =
          [pc |-> "savingUserMessage", ok |-> ok, stopped |-> FALSE,
           before |-> before, messages |-> Append(history, message)]]

UserSends ==
  /\ ~closed
  /\ page = "open" /\ Status = "ready" /\ current = 0 /\ sends < MaxSends
  /\ sends' = sends + 1
  /\ \E ok \in Outcomes :
       LET r == NextRequest
       IN StartRequest(r, User(r, r), Screen, Screen, ok, store)
  /\ UNCHANGED <<initial, page, edit, deletes, visits, ghosts, closed>>

\* `await saveUserMessage` returns or throws.
UserMessageSaveReturns(r) ==
  /\ ~closed
  /\ req[r].pc = "savingUserMessage"
  /\ IF ~req[r].ok
     THEN Finish(r, req[r].before) /\ Done(r)
     ELSE IF req[r].stopped
     THEN Finish(r, Screen) /\ Done(r)
     ELSE /\ req' = [req EXCEPT ![r].pc = "waitingForReply"]
          /\ UNCHANGED <<current, snapshot>>
  /\ UNCHANGED <<chat, store, initial, page, edit, counters, ghosts, closed>>

\* A text-delta arrives and showReply() runs. The title, the model load and
\* the queue all happen while waitingForReply; none of them writes messages.
ReplyTextArrives(r) ==
  /\ ~closed
  /\ req[r].pc \in {"waitingForReply", "streaming"}
  /\ ~req[r].stopped \/ Has("reply-ignores-stop")
  /\ snapshot' = Show(Append(req[r].messages, Reply(r)), "streaming")
  /\ req' = [req EXCEPT ![r].pc = "streaming"]
  /\ UNCHANGED <<chat, store, initial, current, page, edit, counters, ghosts,
                 closed>>

\* Stopped before any text: every path returns through `finally`.
StoppedBeforeReply(r) ==
  /\ ~closed
  /\ req[r].pc = "waitingForReply" /\ req[r].stopped
  /\ Finish(r, Screen) /\ Done(r)
  /\ UNCHANGED <<chat, store, initial, page, edit, counters, ghosts, closed>>

\* The stream ends, or is cut short by Stop with some text. saveMessages()
\* is one transaction: it writes only if the chat still exists.
ReplyEnds(r) ==
  /\ ~closed
  /\ req[r].pc = "streaming"
     \/ (req[r].pc = "waitingForReply" /\ ~req[r].stopped)
  /\ snapshot' = Show(Append(req[r].messages, Reply(r)), "streaming")
  /\ \E ok \in Outcomes :
       /\ store' = IF ok /\ (chat \/ Has("save-without-chat-check"))
                   THEN Append(store, Reply(r)) ELSE store
       /\ req' = [req EXCEPT ![r].pc = "savingReply", ![r].ok = ok]
  /\ UNCHANGED <<chat, initial, current, page, edit, counters, ghosts, closed>>

\* The catch block for a 'service' failure: show the error, start saving it.
ShowServiceError(r) ==
  /\ snapshot' = Show(Append(Screen, Error(r)), Status)
  /\ \E ok \in Outcomes :
       store' = IF ok /\ chat THEN Append(store, Error(r)) ELSE store
  /\ req' = [req EXCEPT ![r].pc = "savingError"]
  /\ UNCHANGED current

\* `await saveMessages` returns or throws. When it throws after Stop, the
\* catch block returns at `if (signal.aborted) return` and tells nobody.
ReplySaveReturns(r) ==
  /\ ~closed
  /\ req[r].pc = "savingReply"
  /\ IF req[r].ok
     THEN Finish(r, Screen) /\ Done(r) /\ UNCHANGED <<store, told>>
     ELSE IF req[r].stopped
     THEN /\ Finish(r, Screen) /\ Done(r) /\ UNCHANGED store
          /\ told' = IF Has("fix-report-after-stop") THEN told \cup {r}
                     ELSE told
     ELSE ShowServiceError(r) /\ told' = told \cup {r}
  /\ UNCHANGED <<chat, initial, page, edit, counters, editLost, cameBack,
                 closed>>

\* No reply: a ChatSDKError is saved ('service'); anything else is only
\* shown ('connection').
ReplyFails(r) ==
  /\ ~closed
  /\ req[r].pc = "waitingForReply" /\ ~req[r].stopped
  /\ \/ ShowServiceError(r)
     \/ /\ Finish(r, Append(Screen, Error(r))) /\ Done(r)
        /\ UNCHANGED store
  /\ UNCHANGED <<chat, initial, page, edit, counters, ghosts, closed>>

ErrorSaveReturns(r) ==
  /\ ~closed
  /\ req[r].pc = "savingError"
  /\ Finish(r, Screen) /\ Done(r)
  /\ UNCHANGED <<chat, store, initial, page, edit, counters, ghosts, closed>>

\* chatWatch: the liveQuery sees that the chat is gone and aborts.
WatchSeesChatDeleted(r) ==
  /\ ~closed
  /\ req[r].pc \in {"waitingForReply", "streaming", "savingReply",
                    "savingError"}
  /\ ~chat /\ ~req[r].stopped
  /\ req' = [req EXCEPT ![r].stopped = TRUE]
  /\ UNCHANGED <<chat, store, snapshot, initial, current, page, edit,
                 counters, ghosts, closed>>

\* chat.tsx: stop. It frees the chat at once only when nothing is being
\* saved (`!request.saving`) and no text has arrived.
UserStops ==
  /\ ~closed
  /\ page = "open" /\ Status # "ready" /\ current # 0
  /\ ~req[current].stopped
  /\ req' = [req EXCEPT ![current].stopped = TRUE]
  /\ LET saving == req[current].pc \in {"savingUserMessage", "savingError"}
     IN IF Status = "submitted" /\ (~saving \/ Has("stop-ignores-saving"))
        THEN Finish(current, Screen)
        ELSE UNCHANGED <<current, snapshot>>
  /\ UNCHANGED <<chat, store, initial, page, edit, counters, ghosts, closed>>

-----------------------------------------------------------------------------
(* chat.tsx: editMessage, with deleteTrailingMessages in db/functions.ts *)

\* Messages are gone, nothing replaced them, and no one deleted the chat.
Loses(e, after, edited, deletesNow) ==
  /\ deletesNow = edit'[e].deletes
  /\ edited \notin Items(after)
  /\ \E m \in Items(edit'[e].stored) : m \notin Items(after)

\* The user submits the editor. The status is checked, the messages on the
\* screen are captured, and getMessageById() starts.
UserEdits(e) ==
  /\ ~closed
  /\ ~Has("fix-atomic-edit")
  /\ page = "open" /\ Status = "ready"
  /\ edit[e].pc = "unused" /\ \A d \in 1..(e - 1) : edit[d].pc # "unused"
  /\ \E i \in 1..Len(Screen) :
       /\ Screen[i].kind = "user"
       /\ edit' = [edit EXCEPT ![e] =
            [pc |-> IF Holds(store, Screen[i]) THEN "found" ELSE "done",
             msg |-> Screen[i], shown |-> SubSeq(Screen, 1, i - 1),
             stored |-> store, trailing |-> {}, deletes |-> deletes]]
  /\ UNCHANGED <<chat, store, snapshot, initial, current, page, req, counters,
                 ghosts, closed>>

\* deleteMessagesByChatIdAfterTimestamp(), first transaction: list the
\* messages that are not older than the edited one.
EditListsMessages(e) ==
  /\ ~closed
  /\ edit[e].pc = "found"
  /\ LET stored == edit[e].stored
         older == Items(SubSeq(stored, 1, Position(stored, edit[e].msg) - 1))
     IN edit' = [edit EXCEPT ![e].pc = "listed",
                             ![e].trailing = Items(store) \ older]
  /\ UNCHANGED <<chat, store, snapshot, initial, current, page, req, counters,
                 ghosts, closed>>

\* Second transaction: delete the listed messages. If it fails, editMessage
\* reports it and returns.
EditDeletesMessages(e) ==
  /\ ~closed
  /\ edit[e].pc = "listed"
  /\ \E ok \in Outcomes :
       /\ store' = IF ok THEN SelectSeq(store, LAMBDA m : m \notin edit[e].trailing)
                   ELSE store
       /\ edit' = [edit EXCEPT ![e].pc = IF ok THEN "deleted" ELSE "done"]
       \* It may delete only what was there when the user submitted the edit.
       /\ editLost' = (editLost \/ (ok /\ \E m \in Items(store) :
            /\ m.kind # "error"
            /\ m \in edit[e].trailing /\ m \notin Items(edit[e].stored)))
  /\ UNCHANGED <<chat, snapshot, initial, current, page, req, counters, told,
                 cameBack, closed>>

\* `void sendMessage(editedMessage)`. sendMessage returns without a word if
\* the chat already has a request.
EditSends(e) ==
  /\ ~closed
  /\ edit[e].pc = "deleted"
  /\ edit' = [edit EXCEPT ![e].pc = "done"]
  /\ LET r == NextRequest
         edited == User(edit[e].msg.id, r)
         history == edit[e].shown
     IN /\ IF current # 0
           THEN UNCHANGED <<chat, store, snapshot, current, req, cameBack>>
           ELSE /\ \E ok \in Outcomes :
                     StartRequest(r, edited, history, history, ok, store)
                /\ cameBack' = (cameBack \/ (~chat /\ chat'
                                             /\ deletes # edit[e].deletes))
        /\ editLost' = (editLost \/ Loses(e, store', edited, deletes))
  /\ UNCHANGED <<initial, page, counters, told, closed>>

\* A possible fix: claim the chat's request at the click, and replace the old
\* messages with the edited one in a single transaction.
UserEditsAtomically(e) ==
  /\ ~closed
  /\ Has("fix-atomic-edit")
  /\ page = "open" /\ Status = "ready" /\ current = 0
  /\ edit[e].pc = "unused" /\ \A d \in 1..(e - 1) : edit[d].pc # "unused"
  /\ \E i \in 1..Len(Screen), writeOk \in Outcomes :
       /\ Screen[i].kind = "user"
       /\ LET r == NextRequest
              edited == User(Screen[i].id, r)
              found == Holds(store, Screen[i])
              kept == IF found
                      THEN SubSeq(store, 1, Position(store, Screen[i]) - 1)
                      ELSE store
          IN /\ edit' = [edit EXCEPT ![e] =
                  [pc |-> "done", msg |-> Screen[i], shown |-> <<>>,
                   stored |-> store, trailing |-> {}, deletes |-> deletes]]
             /\ StartRequest(r, edited, SubSeq(Screen, 1, i - 1), Screen,
                             writeOk /\ found, kept)
             /\ editLost' = (editLost \/ Loses(e, store', edited, deletes))
  /\ UNCHANGED <<initial, page, counters, told, cameBack, closed>>

-----------------------------------------------------------------------------
(* sidebar-history.tsx: handleDelete; use-chat-messages.tsx: loadChat *)

ClosePage ==
  /\ page' = "closed" /\ initial' = <<>>
  /\ snapshot' = IF current = 0 THEN <<>> ELSE snapshot

\* deleteChatById() is one transaction. The page then goes to "/", unless the
\* chat was deleted from another tab.
UserDeletesChat ==
  /\ ~closed
  /\ chat /\ deletes < MaxDeletes
  /\ chat' = FALSE /\ store' = <<>> /\ deletes' = deletes + 1
  /\ \/ ClosePage
     \/ OtherTab /\ UNCHANGED <<page, initial, snapshot>>
  /\ UNCHANGED <<current, req, edit, sends, visits, ghosts, closed>>

UserLeavesPage ==
  /\ ~closed
  /\ page # "closed" /\ visits < MaxVisits
  /\ ClosePage
  /\ UNCHANGED <<chat, store, current, req, edit, counters, ghosts, closed>>

\* loadChat(): getChatById(), then getMessagesByChatId(), then setLoaded().
UserOpensPage ==
  /\ ~closed
  /\ page = "closed" /\ visits < MaxVisits
  /\ visits' = visits + 1
  /\ page' = IF chat THEN "loading" ELSE "rendering"
  /\ UNCHANGED <<chat, store, snapshot, initial, current, req, edit, sends,
                 deletes, ghosts, closed>>

PageReadsMessages ==
  /\ ~closed
  /\ page = "loading"
  /\ page' = "rendering" /\ initial' = store
  /\ UNCHANGED <<chat, store, snapshot, current, req, edit, counters, ghosts,
                 closed>>

PageShowsChat ==
  /\ ~closed
  /\ page = "rendering"
  /\ page' = "open"
  /\ UNCHANGED <<chat, store, snapshot, initial, current, req, edit, counters,
                 ghosts, closed>>

TabCloses ==
  /\ ~closed
  /\ TabCanClose
  /\ closed' = TRUE
  /\ edit' = [e \in Edits |-> IF Editing(e) THEN [edit[e] EXCEPT !.pc = "done"]
                              ELSE edit[e]]
  /\ editLost' = (editLost \/ \E e \in Edits :
                    Editing(e) /\ Loses(e, store, User(0, 0), deletes))
  /\ UNCHANGED <<chat, store, snapshot, initial, current, page, req, counters,
                 told, cameBack>>

-----------------------------------------------------------------------------
Next ==
  \/ UserSends \/ UserStops \/ UserDeletesChat
  \/ UserLeavesPage \/ UserOpensPage \/ PageReadsMessages \/ PageShowsChat
  \/ TabCloses
  \/ \E r \in Requests :
       \/ UserMessageSaveReturns(r) \/ ReplyTextArrives(r)
       \/ StoppedBeforeReply(r) \/ ReplyEnds(r) \/ ReplySaveReturns(r)
       \/ ReplyFails(r) \/ ErrorSaveReturns(r) \/ WatchSeesChatDeleted(r)
  \/ \E e \in Edits :
       \/ UserEdits(e) \/ EditListsMessages(e) \/ EditDeletesMessages(e)
       \/ EditSends(e) \/ UserEditsAtomically(e)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
(* The promises. Error notices are left out: some are never saved, by      *)
(* design. So are replies that the user was told could not be saved.       *)

Kept(messages) == SelectSeq(messages,
  LAMBDA m : m.kind # "error" /\ ~(m.kind = "reply" /\ m.id \in told))

\* When the chat is at rest, a reload shows the same messages.
ScreenMatchesStore ==
  (/\ ~closed /\ page = "open" /\ Status = "ready" /\ chat
   /\ \A e \in Edits : ~Editing(e))
  => Kept(Screen) = Kept(store)

\* An edit either puts the new text in the chat or leaves the chat as it was,
\* and it never deletes a message that was sent after the user submitted it.
EditLosesNothing == ~editLost

\* Work that began before a deletion never brings the chat or a message back.
DeletedChatStaysDeleted == ~cameBack /\ (~chat => store = <<>>)

=============================================================================
