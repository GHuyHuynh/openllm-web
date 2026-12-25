import { useSyncExternalStore } from 'react';
import { useLocation, useMatch } from 'react-router';
import { getChatIdFromUrl, subscribeToChatUrl } from '@/lib/chat-url';

export function useActiveChatId() {
  const { pathname } = useLocation();
  const routedChatId = useMatch('/chat/:id')?.params.id;
  const browserChatId = useSyncExternalStore(
    subscribeToChatUrl,
    getChatIdFromUrl
  );
  return routedChatId ?? (pathname === '/' ? browserChatId : undefined);
}
