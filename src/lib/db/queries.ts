import { ChatSDKError } from '@/lib/errors';
import { db, type Chat, type DBMessage } from '@/lib/db/schema';
import type { ChatId, UserId } from '@/lib/ids';

export async function createUser({ id }: { id: UserId }) {
  try {
    return await db.user.add({ id });
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to create user',
    });
  }
}

export async function getUserById({ id }: { id: UserId }) {
  try {
    return await db.user.get(id);
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to get user by id',
    });
  }
}

export async function saveUserMessage({
  userId,
  message,
}: {
  userId: UserId;
  message: Omit<DBMessage, 'role'>;
}) {
  try {
    return await db.transaction('rw', db.chat, db.message, async () => {
      const id = message.chatId;
      const isNewChat = !(await db.chat.get(id));
      if (isNewChat) {
        await db.chat.add({
          id,
          userId,
          title: '',
          createdAt: message.createdAt,
        });
      }
      await db.message.add({ ...message, role: 'user' });
      return isNewChat;
    });
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to save message',
    });
  }
}

export async function getChatById({ id }: { id: ChatId }) {
  try {
    const selectedChat = await db.chat.get(id);
    if (!selectedChat) {
      return null;
    }
    return selectedChat;
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to get chat by id',
    });
  }
}

export async function getMessageById({ id }: { id: string }) {
  try {
    return await db.message.get(id);
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to get message by id',
    });
  }
}

export type ChatPageCursor =
  { kind: 'first' } | { kind: 'before'; chatId: ChatId };

async function findPageChats({
  userId,
  cursor,
}: {
  userId: UserId;
  cursor: ChatPageCursor;
}): Promise<Chat[]> {
  const userChats = db.chat.where('userId').equals(userId);

  switch (cursor.kind) {
    case 'first':
      return userChats.sortBy('createdAt');
    case 'before': {
      const cursorChat = await db.chat.get(cursor.chatId);
      if (!cursorChat) {
        throw new ChatSDKError({
          type: 'not_found',
          surface: 'database',
          cause: `Chat with id ${cursor.chatId} not found`,
        });
      }
      return userChats
        .and(chat => chat.createdAt < cursorChat.createdAt)
        .sortBy('createdAt');
    }
    default: {
      const _exhaustive: never = cursor;
      return _exhaustive;
    }
  }
}

export async function getChatsByUserId({
  userId,
  limit,
  cursor,
}: {
  userId: UserId;
  limit: number;
  cursor: ChatPageCursor;
}) {
  try {
    const chats = await findPageChats({ userId, cursor });
    chats.reverse();

    return { chats: chats.slice(0, limit), hasMore: chats.length > limit };
  } catch (error) {
    if (error instanceof ChatSDKError) {
      throw error;
    }
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to get chats by user id',
    });
  }
}

export async function saveMessages({
  messages,
}: {
  messages: Array<DBMessage>;
}) {
  try {
    return await db.transaction('rw', db.chat, db.message, async () => {
      const chatIds = [...new Set(messages.map(message => message.chatId))];
      const chats = await db.chat.bulkGet(chatIds);
      if (chats.some(chat => !chat)) return false;
      await db.message.bulkAdd(messages);
      return true;
    });
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to save messages',
    });
  }
}

export async function getMessagesByChatId({ id }: { id: ChatId }) {
  try {
    const messages = await db.message
      .orderBy('createdAt')
      .filter(msg => msg.chatId === id)
      .toArray();
    return messages;
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to get messages by chat id',
    });
  }
}

export async function deleteChatById({ id }: { id: ChatId }) {
  try {
    await db.transaction('rw', db.chat, db.message, async () => {
      await db.chat.delete(id);
      await db.message.where('chatId').equals(id).delete();
    });
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to delete chat by id',
    });
  }
}

export async function updateChatById({
  id,
  title,
  onlyIfUntitled = false,
}: {
  id: ChatId;
  title: string;
  onlyIfUntitled?: boolean;
}) {
  try {
    if (onlyIfUntitled) {
      await db.chat
        .where('id')
        .equals(id)
        .and(chat => !chat.title)
        .modify({ title });
    } else {
      await db.chat.update(id, { title });
    }
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to update chat by id',
    });
  }
}

export async function deleteMessagesByChatIdAfterTimestamp({
  chatId,
  timestamp,
}: {
  chatId: ChatId;
  timestamp: Date;
}) {
  try {
    const messagesToDelete = await db.message
      .where('chatId')
      .equals(chatId)
      .and(message => message.createdAt >= timestamp)
      .toArray();

    const messageIds = messagesToDelete.map(message => message.id);

    if (messageIds.length > 0) {
      return await db.message
        .where('chatId')
        .equals(chatId)
        .and(message => messageIds.includes(message.id))
        .delete();
    }
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to delete messages by chat id after timestamp',
    });
  }
}

export async function getMessageCountByUserId({
  id,
  differenceInHours,
}: {
  id: UserId;
  differenceInHours: number;
}) {
  try {
    const since = new Date(Date.now() - differenceInHours * 60 * 60 * 1000);

    const userChats = await db.chat.where('userId').equals(id).toArray();

    const userChatIds = userChats.map(chat => chat.id);

    if (userChatIds.length === 0) {
      return 0;
    }

    const messageCount = await db.message
      .where('role')
      .equals('user')
      .and(
        message =>
          message.createdAt >= since && userChatIds.includes(message.chatId)
      )
      .count();

    return messageCount;
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to get message count by user id',
    });
  }
}

export async function deleteAllUserData({ userId }: { userId: UserId }) {
  try {
    await db.transaction('rw', [db.chat, db.message, db.user], async () => {
      const chatIds = await db.chat
        .where('userId')
        .equals(userId)
        .primaryKeys();
      await db.message.where('chatId').anyOf(chatIds).delete();
      await db.chat.where('userId').equals(userId).delete();
      await db.user.delete(userId);
    });
  } catch (error) {
    console.error(error);
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Failed to delete all user data',
    });
  }
}
