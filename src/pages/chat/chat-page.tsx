import { useParams } from 'react-router';
import { Chat } from '@/components/core/chat';
import { useChatMessages } from '@/hooks/use-chat-messages';
import { useChatSession } from '@/hooks/use-chat-session';
import { isChatId, type ChatId } from '@/lib/ids';
import { ChatNotFoundPage } from '@/pages/error/chat-not-found-page';
import { ErrorPage } from '@/pages/error/error-page';
import { WaveLoader } from '@/components/ui/wave-loader';

export function ChatPage() {
  const { id = '' } = useParams<{ id: string }>();

  return isChatId(id) ? <ChatRoute id={id} /> : <ChatNotFoundPage />;
}

function ChatRoute({ id }: { id: ChatId }) {
  const snapshot = useChatSession(id);
  const state = useChatMessages(id);

  switch (state.kind) {
    case 'loading':
      return (
        <div className="flex flex-col min-w-0 h-dvh bg-background items-center justify-center">
          <WaveLoader bars={5} message="Loading chat..." />
        </div>
      );
    case 'error':
      return <ErrorPage error={state.error} />;
    case 'unsaved':
      return <Chat key={id} id={id} snapshot={snapshot} isReadonly={false} />;
    case 'saved':
      return (
        <Chat
          key={id}
          id={id}
          initialMessages={state.messages}
          snapshot={snapshot}
          isReadonly={false}
        />
      );
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}
