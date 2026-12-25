import { v4 as uuidv4, validate as isUuid } from 'uuid';

export type ChatId = string & { readonly __brand: 'ChatId' };
export type UserId = string & { readonly __brand: 'UserId' };

export function isChatId(input: string): input is ChatId {
  return isUuid(input);
}

export function isUserId(input: string): input is UserId {
  return isUuid(input);
}

export function createChatId(): ChatId {
  const id = uuidv4();
  if (!isChatId(id)) throw new Error(`Invalid chat id: ${id}`);
  return id;
}

export function createUserId(): UserId {
  const id = uuidv4();
  if (!isUserId(id)) throw new Error(`Invalid user id: ${id}`);
  return id;
}
