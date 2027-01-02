import { type ChatMessage } from '@/lib/types';
import { useEffect, useState, useCallback } from 'react';
import { useSWRConfig } from 'swr';
import { liveQuery } from 'dexie';
import { ChatHeader } from '@/components/core/chat-header';
import { MultimodalInput } from '@/components/core/multimodal-input';
import { Messages } from '@/components/core/messages';
import type { EditMessage } from '@/components/core/message-editor';
import { unstable_serialize } from 'swr/infinite';
import { createChatHistoryPaginationKeyGetter } from '@/actions/fetch-history';
import { Toast, type ToastProps } from '@/components/core/toast';
import { toast as sonnerToast } from 'sonner';
import { useLocation } from 'react-router';
import { useLocalStorage } from 'usehooks-ts';
import { describeReplyFailure, toReplyFailure } from '@/lib/error-reply';
import type { ChatId } from '@/lib/ids';
import { v4 as uuidv4 } from 'uuid';
import { useUserId } from '@/hooks/use-user-id';
import { getChatSession, type ChatSnapshot } from '@/hooks/use-chat-session';
import { replaceChatUrl } from '@/lib/chat-url';
import { WebLLMChatTransport } from '@/ai-module/webllm-transport';
import {
  deviceLostError,
  isDeviceLost,
  onEngineProgress,
} from '@/ai-module/webllm-engine';
import {
  saveMessages,
  saveUserMessage,
  getChatById,
  updateChatById,
} from '@/lib/db/queries';
import { deleteTrailingMessages } from '@/lib/db/functions';
import { generateTitleFromUserMessage } from '@/actions/actions';

function toast(props: Omit<ToastProps, 'id'>) {
  return sonnerToast.custom(id => <Toast id={id} {...props} />);
}

const transport = new WebLLMChatTransport();
const emptyMessages: ChatMessage[] = [];

export function Chat({
  id,
  initialMessages = emptyMessages,
  snapshot,
  isReadonly,
}: {
  id: ChatId;
  initialMessages?: ChatMessage[];
  snapshot: ChatSnapshot | undefined;
  isReadonly: boolean;
}) {
  const { mutate } = useSWRConfig();
  const userId = useUserId();
  const [draft, setDraft] = useLocalStorage('input', '');
  const [input, setInput] = useState(draft);
  const updateInput = useCallback(
    (value: string) => {
      setInput(value);
      setDraft(value);
    },
    [setDraft]
  );
  const { messages = initialMessages, status = 'ready' } = snapshot ?? {};

  useEffect(
    () =>
      onEngineProgress(report => {
        if (report.progress >= 1) {
          sonnerToast.dismiss('model-load');
          return;
        }
        sonnerToast.loading(
          `Loading model on your device: ${Math.round(report.progress * 100)}%`,
          {
            id: 'model-load',
            description: 'First visit only. Later visits load from cache.',
          }
        );
      }),
    []
  );

  const sendMessage = useCallback(
    async (message: ChatMessage, options?: { history?: ChatMessage[] }) => {
      if (message.role !== 'user') return;
      const session = getChatSession(id);
      if (session.request) return;
      const controller = new AbortController();
      const { signal } = controller;
      const request = { controller, saving: true };
      session.request = request;

      const previousMessages =
        options?.history ?? session.snapshot?.messages ?? initialMessages;
      const currentMessages = [...previousMessages, message];
      session.update(currentMessages, 'submitted');

      const historyKey = unstable_serialize(
        createChatHistoryPaginationKeyGetter(userId)
      );
      let isNewChat: boolean;
      try {
        isNewChat = await saveUserMessage({
          userId,
          message: {
            id: message.id,
            parts: message.parts,
            createdAt: new Date(),
            chatId: id,
          },
        });
      } catch {
        session.finish(request, previousMessages);
        toast({
          type: 'error',
          description: 'Error saving message',
        });
        return;
      }
      request.saving = false;

      const chatWatch = liveQuery(() => getChatById({ id })).subscribe({
        next: chat => {
          if (!chat) controller.abort();
        },
        error: error => console.error('Failed to watch chat deletion:', error),
      });

      const assistantMessageId = uuidv4();
      try {
        if (isNewChat) void mutate(historyKey);
        signal.throwIfAborted();
        if (isNewChat) {
          const title = await generateTitleFromUserMessage({ message, signal });
          signal.throwIfAborted();
          if (title !== 'Untitled') {
            try {
              await updateChatById({ id, title, onlyIfUntitled: true });
              void mutate(historyKey);
            } catch (error) {
              console.error('Failed to save generated title:', error);
            }
          }
        }

        signal.throwIfAborted();
        const stream = await transport.sendMessages({
          trigger: 'submit-message',
          chatId: id,
          messageId: assistantMessageId,
          messages: currentMessages,
          abortSignal: signal,
        });
        signal.throwIfAborted();

        const reader = stream.getReader();
        let accumulatedContent = '';

        const showReply = () => {
          const reply: ChatMessage = {
            id: assistantMessageId,
            role: 'assistant',
            parts: [{ type: 'text', text: accumulatedContent }],
          };
          session.update([...currentMessages, reply], 'streaming');
          return reply;
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done || signal.aborted) break;

          if (value.type === 'text-delta' && value.delta) {
            accumulatedContent += value.delta;
            showReply();
          } else if (value.type === 'error' && !accumulatedContent) {
            throw isDeviceLost(value.errorText)
              ? deviceLostError()
              : new Error(value.errorText);
          }
        }

        if (signal.aborted && !accumulatedContent) return;

        const reply = showReply();
        await saveMessages({
          messages: [{ ...reply, createdAt: new Date(), chatId: id }],
        });

        void mutate(historyKey);
      } catch (error) {
        if (signal.aborted) return;

        const failure = toReplyFailure(error);
        const { reply, toast: toastText } = describeReplyFailure(failure);
        const errorMessage: ChatMessage = {
          id: uuidv4(),
          role: 'assistant',
          parts: [{ type: 'text', text: reply }],
        };

        const { messages = currentMessages, status = 'submitted' } =
          session.snapshot ?? {};
        session.update([...messages, errorMessage], status);

        switch (failure.kind) {
          case 'service':
            console.error('ChatSDKError detected:', {
              chatId: id,
              messageId: message.id,
              type: failure.error.type,
              surface: failure.error.surface,
              message: failure.error.message,
              cause: failure.error.cause,
            });
            request.saving = true;
            try {
              await saveMessages({
                messages: [
                  { ...errorMessage, createdAt: new Date(), chatId: id },
                ],
              });
            } catch (saveError) {
              console.error('Failed to save error message:', saveError);
            }
            break;
          case 'connection':
            console.error('Failed to get a reply:', {
              chatId: id,
              messageId: message.id,
              error: failure.error,
            });
            break;
          default: {
            const _exhaustive: never = failure;
            void _exhaustive;
          }
        }

        toast({ type: 'error', description: toastText });
      } finally {
        chatWatch.unsubscribe();
        session.finish(request);
      }
    },
    [id, userId, initialMessages, mutate]
  );

  const stop = useCallback(() => {
    const session = getChatSession(id);
    const { request } = session;
    if (!request) return;
    request.controller.abort();
    if (!request.saving && session.snapshot?.status === 'submitted') {
      session.finish(request);
    }
  }, [id]);

  const editMessage = useCallback<EditMessage>(
    async ({ message, text }) => {
      const { messages: current = initialMessages, status = 'ready' } =
        getChatSession(id).snapshot ?? {};
      if (status !== 'ready') {
        toast({
          type: 'error',
          description: 'Wait for the current response to finish first.',
        });
        return false;
      }

      const index = current.findIndex(m => m.id === message.id);
      if (index === -1) return false;

      try {
        await deleteTrailingMessages({ id: message.id });
      } catch (error) {
        console.error('Failed to delete trailing messages:', error);
        toast({
          type: 'error',
          description: 'Could not edit this message. Please try again.',
        });
        return false;
      }

      const editedMessage: ChatMessage = {
        ...message,
        parts: [{ type: 'text', text }],
      };

      void sendMessage(editedMessage, {
        history: current.slice(0, index),
      });
      return true;
    },
    [id, initialMessages, sendMessage]
  );

  const { search } = useLocation();

  useEffect(() => {
    if (search !== window.location.search) return;
    const query = new URLSearchParams(search).get('query');
    if (!query) return;

    replaceChatUrl(id);
    void sendMessage({
      id: uuidv4(),
      role: 'user',
      parts: [{ type: 'text', text: query }],
    });
  }, [search, sendMessage, id]);

  return (
    <>
      <div className="flex flex-col min-w-0 h-dvh bg-background">
        <ChatHeader
          isReadonly={isReadonly}
          contextMessages={snapshot?.contextMessages ?? initialMessages}
        />

        <Messages
          chatId={id}
          status={status}
          messages={messages}
          editMessage={editMessage}
          isReadonly={isReadonly}
        />

        <form className="flex mx-auto px-4 bg-background pb-1 md:pb-2 gap-2 w-full md:max-w-3xl">
          {!isReadonly && (
            <MultimodalInput
              chatId={id}
              input={input}
              setInput={updateInput}
              status={status}
              stop={stop}
              messages={messages}
              sendMessage={sendMessage}
            />
          )}
        </form>
        <div className="mx-auto px-4 pb-1 md:pb-2 bg-background w-full md:max-w-3xl text-xs text-muted-foreground text-center space-y-1">
          <p>
            The AI model runs on your device • All chat history is stored in
            your browser
          </p>
        </div>
      </div>
    </>
  );
}
