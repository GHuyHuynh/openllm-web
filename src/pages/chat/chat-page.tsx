import { useParams } from 'react-router';
import { Chat } from '@/components/core/chat';
import { DataStreamHandler } from '@/components/core/data-stream-handler';
import { useChatMessages } from '@/hooks/use-chat-messages';
import { useChatSession } from '@/hooks/use-chat-session';
import { validate as uuidValidate } from 'uuid';
import { ChatNotFoundPage } from '@/pages/error/chat-not-found-page';
import { ErrorPage } from '@/pages/error/error-page';
import { WaveLoader } from '@/components/ui/wave-loader';

export function ChatPage() {
  const { id } = useParams<{ id: string }>();
  const snapshot = useChatSession(id ?? '');
  const { messages, isLoading, error, chatExists } = useChatMessages(id ?? '');

  if (!id) {
    // Redirect to home if no ID is provided
    window.location.href = '/';
    return null;
  }

  if (isLoading) {
    return (
      <div className="flex flex-col min-w-0 h-dvh bg-background items-center justify-center">
        <WaveLoader bars={5} message="Loading chat..." />
      </div>
    );
  }

  if (error) {
    return <ErrorPage error={error} />;
  }

  // Check if this is a valid UUID format (indicating a new chat that may not be saved yet)
  const isValidUUID = uuidValidate(id);

  if (!chatExists && !isLoading) {
    // If it's a valid UUID, it might be a new chat - allow it to proceed
    // If it's not a valid UUID, show chat not found page
    if (!isValidUUID) {
      return <ChatNotFoundPage />;
    }
    // For valid UUIDs that don't exist in DB yet, proceed with empty messages
    // The chat will be created when the first message is sent
  }

  return (
    <>
      <Chat
        key={id}
        id={id}
        initialMessages={messages}
        snapshot={snapshot}
        isReadonly={false}
      />
      <DataStreamHandler />
    </>
  );
}
