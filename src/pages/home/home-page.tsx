import { Chat } from '@/components/core/chat';
import { useChatSession } from '@/hooks/use-chat-session';
import { createChatId } from '@/lib/ids';
import { useState } from 'react';
import { useLocation } from 'react-router';

function HomeChat() {
  const [id] = useState(createChatId);
  const snapshot = useChatSession(id);
  return <Chat id={id} snapshot={snapshot} isReadonly={false} />;
}

export function HomePage() {
  const { key } = useLocation();

  return <HomeChat key={key} />;
}
