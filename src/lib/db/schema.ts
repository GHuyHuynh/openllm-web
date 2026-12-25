import Dexie, { type Table } from 'dexie';
import { z } from 'zod';
import type { ReasoningUIPart, TextUIPart } from 'ai';
import type { ChatId, UserId } from '@/lib/ids';

export type User = {
  id: UserId;
};

export type Chat = {
  id: ChatId;
  title: string;
  createdAt: Date;
  userId: UserId;
};

export const messageRoleSchema = z.enum(['system', 'user', 'assistant']);

export type MessageRole = z.infer<typeof messageRoleSchema>;

export const storedPartSchema: z.ZodType<TextUIPart | ReasoningUIPart> =
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), text: z.string() }),
    z.object({ type: z.literal('reasoning'), text: z.string() }),
  ]);

/**
 * A row in the message table. Older versions of the app wrote some of the rows,
 * so `role` and `parts` stay loose here and `convertToUIMessages` parses them.
 */
export type DBMessage = {
  id: string;
  chatId: ChatId;
  role: string;
  createdAt: Date;
  parts?: unknown;
};

class OpenLLMDatabase extends Dexie {
  readonly chat: Table<Chat, ChatId>;
  readonly message: Table<DBMessage, string>;
  readonly user: Table<User, UserId>;

  constructor() {
    super('openllm-db');
    this.version(1).stores({
      chat: '&id, title, createdAt, userId',
      message: '&id, chatId, role, createdAt, parts',
      user: '&id',
    });
    this.chat = this.table('chat');
    this.message = this.table('message');
    this.user = this.table('user');
  }
}

export const db = new OpenLLMDatabase();
