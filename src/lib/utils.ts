import type { CoreAssistantMessage, CoreToolMessage, UIMessage } from 'ai';
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { ChatMessage } from '@/lib/types';
import {
  messageRoleSchema,
  storedPartSchema,
  type DBMessage,
} from '@/lib/db/schema';
import { formatISO } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

type ResponseMessageWithoutId = CoreToolMessage | CoreAssistantMessage;
type ResponseMessage = ResponseMessageWithoutId & { id: string };

export function getMostRecentUserMessage(messages: Array<UIMessage>) {
  const userMessages = messages.filter(message => message.role === 'user');
  return userMessages.at(-1);
}

export function getTrailingMessageId({
  messages,
}: {
  messages: Array<ResponseMessage>;
}): string | null {
  const trailingMessage = messages.at(-1);

  if (!trailingMessage) return null;

  return trailingMessage.id;
}

export function sanitizeText(text: string) {
  return text.replace('<has_function_call>', '');
}

export function convertToUIMessages(messages: DBMessage[]): ChatMessage[] {
  return messages.flatMap(message => {
    const role = messageRoleSchema.safeParse(message.role);
    if (!role.success) {
      console.error('Skipped a stored message with an unknown role', {
        messageId: message.id,
        chatId: message.chatId,
        role: message.role,
      });
      return [];
    }

    return {
      id: message.id,
      role: role.data,
      parts: parseStoredParts(message.parts),
      metadata: {
        createdAt: formatISO(message.createdAt),
      },
    };
  });
}

function parseStoredParts(parts: unknown): ChatMessage['parts'] {
  if (!Array.isArray(parts)) return [];
  return parts.flatMap((part: unknown) => {
    const parsed = storedPartSchema.safeParse(part);
    return parsed.success ? parsed.data : [];
  });
}

export function getTextFromMessage(message: ChatMessage): string {
  return message.parts
    .filter(part => part.type === 'text')
    .map(part => part.text)
    .join('');
}
