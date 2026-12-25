import { getChatsByUserId, type ChatPageCursor } from '@/lib/db/queries';
import type { UserId } from '@/lib/ids';

type ChatHistoryPageKey = Parameters<typeof getChatsByUserId>[0];

export type ChatHistory = Awaited<ReturnType<typeof getChatsByUserId>>;

const PAGE_SIZE = 20;

export function createChatHistoryPaginationKeyGetter(userId: UserId) {
  const pageKey = (cursor: ChatPageCursor): ChatHistoryPageKey => ({
    userId,
    limit: PAGE_SIZE,
    cursor,
  });

  return (
    pageIndex: number,
    previousPage: ChatHistory | null
  ): ChatHistoryPageKey | null => {
    if (pageIndex === 0) return pageKey({ kind: 'first' });
    if (!previousPage?.hasMore) return null;

    const oldestChat = previousPage.chats.at(-1);
    return oldestChat
      ? pageKey({ kind: 'before', chatId: oldestChat.id })
      : null;
  };
}

export function fetchChatHistory(
  key: ChatHistoryPageKey
): Promise<ChatHistory> {
  return getChatsByUserId(key);
}
