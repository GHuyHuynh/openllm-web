import { useState, useEffect } from 'react';
import { getMessagesByChatId, getChatById } from '@/lib/db/queries';
import { convertToUIMessages } from '@/lib/utils';
import type { ChatMessage } from '@/lib/types';
import type { ChatId, UserId } from '@/lib/ids';
import { useUserId } from '@/hooks/use-user-id';
import { ChatSDKError } from '@/lib/errors';

type LoadedChat =
  | { kind: 'unsaved' }
  | { kind: 'saved'; messages: ChatMessage[] }
  | { kind: 'error'; error: Error };

export type ChatMessagesState = { kind: 'loading' } | LoadedChat;

const loading: ChatMessagesState = { kind: 'loading' };

async function loadChat({
  chatId,
  userId,
}: {
  chatId: ChatId;
  userId: UserId;
}): Promise<LoadedChat> {
  try {
    const chat = await getChatById({ id: chatId });
    if (!chat) return { kind: 'unsaved' };

    if (chat.userId !== userId) {
      throw new ChatSDKError({
        type: 'forbidden',
        surface: 'chat',
        cause: 'You do not have access to this chat',
      });
    }

    const messages = await getMessagesByChatId({ id: chatId });
    return { kind: 'saved', messages: convertToUIMessages(messages) };
  } catch (error) {
    return {
      kind: 'error',
      error:
        error instanceof Error
          ? error
          : new Error('Failed to load chat messages'),
    };
  }
}

export function useChatMessages(chatId: ChatId): ChatMessagesState {
  const userId = useUserId();
  const [loaded, setLoaded] = useState<{ chatId: ChatId; chat: LoadedChat }>();

  useEffect(() => {
    let isCancelled = false;

    void loadChat({ chatId, userId }).then(chat => {
      if (!isCancelled) setLoaded({ chatId, chat });
    });

    return () => {
      isCancelled = true;
    };
  }, [chatId, userId]);

  return loaded?.chatId === chatId ? loaded.chat : loading;
}
