import {
  getMessageById,
  deleteMessagesByChatIdAfterTimestamp,
} from '@/lib/db/queries';
import { ChatSDKError } from '@/lib/errors';

export async function deleteTrailingMessages({ id }: { id: string }) {
  const message = await getMessageById({ id });
  if (!message) {
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'database',
      cause: 'Message not found',
    });
  }

  await deleteMessagesByChatIdAfterTimestamp({
    chatId: message.chatId,
    timestamp: message.createdAt,
  });
}
