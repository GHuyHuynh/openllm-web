## Problem

Every page shows the same browser tab title, `OpenLLM`. With several chats open
in different tabs, you can't tell them apart.

## Expected

- On `/chat/:id`, the tab title is `<chat title> · OpenLLM`.
- While the chat has no generated title yet, or on a new chat, the tab title is `New chat · OpenLLM`.
- The home, about and contact pages show `OpenLLM`, `About · OpenLLM` and `Contact · OpenLLM`.
- The title updates when the chat's generated title arrives, without a reload.
- `bun run lint` and `bun run build` pass.

## Notes

Chat titles are generated in `src/ai-module/title-transport.ts` and stored in
Dexie. A small `useDocumentTitle` hook in `src/hooks/` is probably enough. No
new dependencies.
