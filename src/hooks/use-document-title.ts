import { useEffect } from 'react';
import { matchPath, useLocation } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useActiveChatId } from '@/hooks/use-active-chat-id';
import { useUserId } from '@/hooks/use-user-id';
import { isChatId } from '@/lib/ids';
import { getChatById } from '@/lib/db/queries';

export function useDocumentTitle() {
  const { pathname } = useLocation();
  const userId = useUserId();
  const chatId = useActiveChatId();
  const chat = useLiveQuery(
    () =>
      chatId && isChatId(chatId)
        ? getChatById({ id: chatId }).catch(() => null)
        : null,
    [chatId]
  );

  let title = 'OpenLLM';
  if (chatId) {
    // The live query can still hold the previous chat while loading this one.
    const chatTitle =
      chat?.id === chatId && chat.userId === userId
        ? chat.title?.trim()
        : undefined;
    title = `${chatTitle || 'New chat'} · OpenLLM`;
  } else if (matchPath('/about', pathname)) {
    title = 'About · OpenLLM';
  } else if (matchPath('/contact', pathname)) {
    title = 'Contact · OpenLLM';
  }

  useEffect(() => {
    document.title = title;
  }, [title]);
}
