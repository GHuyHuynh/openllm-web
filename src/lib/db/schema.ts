import Dexie, { type EntityTable } from 'dexie';

export type User = {
  id: string;
};

export type Chat = {
  id: string;
  title: string;
  createdAt: Date;
  userId: string;
};

export type DBMessage = {
  id: string;
  chatId: string;
  role: string;
  createdAt: Date;
  parts?: unknown;
};

export interface OpenLLMDatabase extends Dexie {
  chat: EntityTable<Chat, 'id'>;
  message: EntityTable<DBMessage, 'id'>;
  user: EntityTable<User, 'id'>;
}

export const db = new Dexie('openllm-db') as OpenLLMDatabase;

db.version(1).stores({
  chat: '&id, title, createdAt, userId',
  message: '&id, chatId, role, createdAt, parts',
  user: '&id',
});
