import { useEffect, useSyncExternalStore } from 'react';
import { matchPath, useLocation, useMatch } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useUserId } from '@/hooks/use-user-id';
import { getChatIdFromUrl, subscribeToChatUrl } from '@/lib/chat-url';
import { getChatById } from '@/lib/db/queries';

export function useDocumentTitle() {
  const { pathname } = useLocation();
  const userId = useUserId();
  const routedChatId = useMatch('/chat/:id')?.params.id;
  const browserChatId = useSyncExternalStore(
    subscribeToChatUrl,
    getChatIdFromUrl
  );
  // The home chat can update the URL without changing the router location.
  const chatId = routedChatId ?? (pathname === '/' ? browserChatId : undefined);
  const chat = useLiveQuery(
    () => (chatId ? getChatById({ id: chatId }).catch(() => null) : null),
    [chatId]
  );

  let title = 'OpenLLM';
  if (chatId) {
    // The live query can still hold the previous chat while loading this one.
    const chatTitle =
      chat?.id === chatId && chat.userId === userId
        ? chat.title?.trim()
        : undefined;
    // Title generation stores 'Untitled' when it has no title to save.
    const displayTitle = chatTitle === 'Untitled' ? undefined : chatTitle;
    title = `${displayTitle || 'New chat'} · OpenLLM`;
  } else if (matchPath('/about', pathname)) {
    title = 'About · OpenLLM';
  } else if (matchPath('/contact', pathname)) {
    title = 'Contact · OpenLLM';
  }

  useEffect(() => {
    document.title = title;
  }, [title]);
}
