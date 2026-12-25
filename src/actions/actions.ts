import { type UIMessage } from 'ai';
import {
  deleteAllUserData,
  deleteChatById,
  updateChatById,
} from '@/lib/db/queries';
import { getTitleTransport } from '@/ai-module/title-transport';
import { v4 as uuidv4 } from 'uuid';
import type { ChatId, UserId } from '@/lib/ids';

export async function generateTitleFromUserMessage({
  message,
  signal,
}: {
  message: UIMessage;
  signal: AbortSignal;
}): Promise<string> {
  try {
    const transport = getTitleTransport();

    const titleMessages: UIMessage[] = [
      {
        id: uuidv4(),
        role: 'system',
        parts: [
          {
            type: 'text',
            text: "You are a title generator. Read the user's message and create a short title (2-8 words) that summarizes their question or topic. Respond with ONLY the title text - no JSON, no formatting, no explanations, no quotes.",
          },
        ],
      },
      {
        id: uuidv4(),
        role: 'user',
        parts: [
          {
            type: 'text',
            text: `Generate a title for this message: ${JSON.stringify(
              message.parts
                .filter(p => p.type === 'text')
                .map(p => p.text)
                .join('')
            )}`,
          },
        ],
      },
    ];

    const stream = await transport.sendMessages({
      trigger: 'submit-message',
      chatId: 'title-generation',
      messageId: uuidv4(),
      messages: titleMessages,
      abortSignal: signal,
    });

    const reader = stream.getReader();
    let title = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      if (value.type === 'text-delta') {
        title += value.delta;
      }
    }

    const cleanTitle = title.trim().replace(/^["']|["']$/g, '');
    return cleanTitle || 'Untitled';
  } catch {
    return 'Untitled';
  }
}

export async function deleteChatAction({ id }: { id: ChatId }) {
  await deleteChatById({ id });
}

export async function editChatTitleAction({
  id,
  title,
}: {
  id: ChatId;
  title: string;
}) {
  await updateChatById({ id, title });
}

export async function deleteAllUserDataAction({ userId }: { userId: UserId }) {
  await deleteAllUserData({ userId });
}

export async function saveChatModelAsCookie(model: string) {
  document.cookie = `chat-model=${model}; path=/; max-age=31536000;`;
}
