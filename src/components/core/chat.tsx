import { type ChatMessage } from '@/lib/types';
import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useSWRConfig } from 'swr';
import { liveQuery } from 'dexie';
import { ChatHeader } from '@/components/core/chat-header';
import { MultimodalInput } from '@/components/core/multimodal-input';
import { Messages } from '@/components/core/messages';
import { unstable_serialize } from 'swr/infinite';
import { createChatHistoryPaginationKeyGetter } from '@/actions/fetch-history';
import { Toast, type ToastProps } from '@/components/core/toast';
import { toast as sonnerToast } from 'sonner';
import { useLocation } from 'react-router';
import { ChatSDKError } from '@/lib/errors';
import { v4 as uuidv4 } from 'uuid';
import { useUserId } from '@/hooks/use-user-id';
import { replaceChatUrl } from '@/lib/chat-url';
import { WebLLMChatTransport } from '@/ai-module/webllm-transport';
import { onEngineProgress } from '@/ai-module/webllm-engine';
import {
  saveMessages,
  saveChat,
  getChatById,
  updateChatById,
} from '@/lib/db/queries';
import { deleteTrailingMessages } from '@/lib/db/functions';
import { generateTitleFromUserMessage } from '@/actions/actions';
//import { Banner } from '@/components/ui/banner';

function toast(props: Omit<ToastProps, 'id'>) {
  return sonnerToast.custom(id => <Toast id={id} {...props} />);
}

const globalStreamingState = {
  messageId: '',
  content: '',
  isStreaming: false,
};

export function Chat({
  id,
  initialMessages,
  isReadonly,
}: {
  id: string;
  initialMessages: ChatMessage[];
  isReadonly: boolean;
}) {
  const { mutate } = useSWRConfig();
  const userId = useUserId();
  const [input, setInput] = useState<string>('');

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

  const transport = useMemo(() => {
    return new WebLLMChatTransport({
      onStreamingUpdate: (messageId: string, content: string) => {
        globalStreamingState.messageId = messageId;
        globalStreamingState.content = content;
        globalStreamingState.isStreaming = true;
      },
      onStreamingEnd: () => {
        globalStreamingState.isStreaming = false;
      },
    });
  }, []);

  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [status, setStatus] = useState<'ready' | 'submitted' | 'streaming'>(
    'ready'
  );
  const messagesRef = useRef(messages);
  const activeSend = useRef<{
    controller: AbortController;
    saving: boolean;
  } | null>(null);

  const sendMessage = useCallback(
    async (message: ChatMessage, options?: { history?: ChatMessage[] }) => {
      if (activeSend.current) return;
      const controller = new AbortController();
      const { signal } = controller;
      const request = { controller, saving: true };
      activeSend.current = request;

      // An edit supplies the history that precedes the edited message.
      const currentMessages = [
        ...(options?.history ?? messagesRef.current),
        message,
      ];
      messagesRef.current = currentMessages;
      setMessages(currentMessages);
      setStatus('submitted');

      const historyKey = unstable_serialize(
        createChatHistoryPaginationKeyGetter(userId)
      );
      let isNewChat = false;
      try {
        const existingChat = await getChatById({ id });
        isNewChat = !existingChat && message.role === 'user';
        if (isNewChat) {
          await saveChat({ id, userId, title: '' });
        }

        const saved = await saveMessages({
          messages: [
            {
              id: message.id,
              role: message.role,
              parts: message.parts,
              createdAt: new Date(),
              chatId: id,
            },
          ],
        });
        if (!saved) controller.abort();
      } catch {
        toast({
          type: 'error',
          description: 'Error saving message',
        });
        activeSend.current = null;
        setStatus('ready');
        return;
      }
      request.saving = false;

      const chatWatch = liveQuery(() => getChatById({ id })).subscribe({
        next: chat => {
          if (!chat) controller.abort();
        },
        error: error => console.error('Failed to watch chat deletion:', error),
      });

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
        const assistantMessageId = uuidv4();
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
        let lastUpdateTime = 0;
        const UPDATE_THROTTLE = 1; // Adjust this value to control the update frequency

        while (true) {
          const { done, value } = await reader.read();
          if (done || signal.aborted) break;
          if (value.type === 'error') {
            throw new ChatSDKError('offline:chat', value.errorText);
          }

          if (value.type === 'text-delta' && value.delta) {
            if (!accumulatedContent) {
              setMessages(prev => [
                ...prev,
                {
                  id: assistantMessageId,
                  role: 'assistant',
                  parts: [{ type: 'text', text: value.delta }],
                },
              ]);
              setStatus('streaming');
              globalStreamingState.messageId = assistantMessageId;
            }
            accumulatedContent += value.delta;
            globalStreamingState.content = accumulatedContent;

            // Throttle UI updates for smoother streaming
            const now = Date.now();
            if (now - lastUpdateTime > UPDATE_THROTTLE) {
              setMessages(current =>
                current.map(msg =>
                  msg.id === assistantMessageId
                    ? {
                        ...msg,
                        parts: [{ type: 'text', text: accumulatedContent }],
                      }
                    : msg
                )
              );
              lastUpdateTime = now;
            }
          }
        }

        // Keep any text already streamed, but never create an empty reply on Stop.
        if (!accumulatedContent) return;

        // Final update to ensure all content is displayed
        setMessages(current =>
          current.map(msg =>
            msg.id === assistantMessageId
              ? { ...msg, parts: [{ type: 'text', text: accumulatedContent }] }
              : msg
          )
        );

        await saveMessages({
          messages: [
            {
              id: assistantMessageId,
              role: 'assistant',
              parts: [{ type: 'text', text: accumulatedContent }],
              createdAt: new Date(),
              chatId: id,
            },
          ],
        });

        void mutate(historyKey);
      } catch (error) {
        if (signal.aborted) return;

        console.log('Error caught in chat component:', error);

        if (error instanceof ChatSDKError) {
          console.log(
            'ChatSDKError detected:',
            error.type,
            error.surface,
            error.message
          );

          // Create an assistant message with the error (marked as error with special prefix)
          const errorMessageId = uuidv4();
          const errorMessage: ChatMessage = {
            id: errorMessageId,
            role: 'assistant',
            parts: [
              {
                type: 'text',
                text: `[ERROR_MESSAGE] **Service Error**\n\n${error.message}\n\n**What you can do:**\n\n- Check your model configuration\n- Try again in a few moments\n- [Contact us](/contact) if the issue persists\n\nWe apologize for the inconvenience and are here to help resolve this issue.`,
              },
            ],
          };

          // Add the error message to the chat
          setMessages(prev => [...prev, errorMessage]);

          // Save the error message to the database
          try {
            await saveMessages({
              messages: [
                {
                  id: errorMessageId,
                  role: 'assistant',
                  parts: errorMessage.parts,
                  createdAt: new Date(),
                  chatId: id,
                },
              ],
            });
          } catch (saveError) {
            console.error('Failed to save error message:', saveError);
          }

          // Also show toast for immediate feedback
          toast({
            type: 'error',
            description: error.message,
          });
        } else {
          // Handle other errors
          console.log('Generic error:', error);

          // Create a generic error message
          const errorMessageId = uuidv4();
          const errorMessage: ChatMessage = {
            id: errorMessageId,
            role: 'assistant',
            parts: [
              {
                type: 'text',
                text: `[ERROR_MESSAGE] **Connection Error**\n\nFailed to send your message. This may be due to a temporary connectivity issue.\n\n**What you can do:**\n\n- Check your internet connection\n- Verify your model configuration\n- Try sending your message again\n- [Contact us](/contact) if the issue persists\n\nWe apologize for the inconvenience and are here to help resolve this issue.`,
              },
            ],
          };

          // Add the error message to the chat
          setMessages(prev => [...prev, errorMessage]);

          toast({
            type: 'error',
            description: 'Failed to send message. Please try again.',
          });
        }
      } finally {
        chatWatch.unsubscribe();
        // A stopped send may finish after a follow-up has already started.
        if (activeSend.current === request) {
          activeSend.current = null;
          setStatus('ready');
          globalStreamingState.isStreaming = false;
        }
      }
    },
    [id, userId, transport, mutate]
  );

  const stop = useCallback(() => {
    const request = activeSend.current;
    request?.controller.abort();
    // Finish saving the user message before allowing another send.
    if (request?.saving) return;
    activeSend.current = null;
    setStatus('ready');
    globalStreamingState.isStreaming = false;
  }, []);

  // Messages are memoised and only re-render when their own content changes,
  // so editMessage reads the latest state through refs instead of a closure.
  const statusRef = useRef(status);
  const sendMessageRef = useRef(sendMessage);
  useEffect(() => {
    messagesRef.current = messages;
    statusRef.current = status;
    sendMessageRef.current = sendMessage;
  }, [messages, status, sendMessage]);

  const editMessage = useCallback(
    async (message: ChatMessage, text: string): Promise<boolean> => {
      if (statusRef.current !== 'ready') {
        toast({
          type: 'error',
          description: 'Wait for the current response to finish first.',
        });
        return false;
      }

      const current = messagesRef.current;
      const index = current.findIndex(m => m.id === message.id);
      if (index === -1) return false;

      try {
        // Removes the edited message and everything after it from IndexedDB.
        // sendMessage saves the edited message again under the same id.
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

      void sendMessageRef.current(editedMessage, {
        history: current.slice(0, index),
      });
      return true;
    },
    []
  );

  const { search } = useLocation();

  useEffect(() => {
    // React Router can still expose the query after the browser URL consumes it.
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
        {/* <Banner
          type="alert"
          title="Due to high demand, we decided to limit API access and chat access to selected users."
          description="If you are interested in using the API or chat, please "
          linkText="contact us"
          linkUrl={`${BASE_URL}/contact`}
          defaultVisible={true}
        /> */}
        <ChatHeader isReadonly={isReadonly} />

        <Messages
          chatId={id}
          status={status}
          messages={messages}
          editMessage={editMessage}
          isReadonly={isReadonly}
          isArtifactVisible={false}
        />

        <form className="flex mx-auto px-4 bg-background pb-1 md:pb-2 gap-2 w-full md:max-w-3xl">
          {!isReadonly && (
            <MultimodalInput
              chatId={id}
              input={input}
              setInput={setInput}
              status={status}
              stop={stop}
              messages={messages}
              setMessages={setMessages}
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
