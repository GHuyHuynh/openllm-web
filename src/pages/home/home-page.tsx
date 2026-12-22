import { Chat } from '@/components/core/chat';
import { useChatSession } from '@/hooks/use-chat-session';
import { v4 as uuidv4 } from 'uuid';
import { DataStreamHandler } from '@/components/core/data-stream-handler';
import { useState } from 'react';
import { useLocation } from 'react-router';

function HomeChat() {
  const [id] = useState(() => uuidv4());
  const snapshot = useChatSession(id);
  return <Chat id={id} snapshot={snapshot} isReadonly={false} />;
}

export function HomePage() {
  const { key } = useLocation();

  return (
    <>
      {/* A router visit starts a new chat; replacing the browser URL does not. */}
      <HomeChat key={key} />
      <DataStreamHandler />
    </>
  );
}
