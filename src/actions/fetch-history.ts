import type { Chat } from '@/lib/db/schema';
import { getChatsByUserId } from '@/lib/db/queries';
import { ChatSDKError } from '@/lib/errors';

export interface GetChatHistoryWithPaginationParams {
  userId: string;
  limit: number;
  startingAfter: string | null;
  endingBefore: string | null;
}

export interface ChatHistory {
  chats: Chat[];
  hasMore: boolean;
}

const PAGE_SIZE = 20;

function getChatHistoryPaginationKey(
  userId: string,
  pageIndex: number,
  previousPageData: ChatHistory | null
): GetChatHistoryWithPaginationParams | null {
  const defaultGetChatHistoryParams: GetChatHistoryWithPaginationParams = {
    userId,
    limit: PAGE_SIZE,
    startingAfter: null,
    endingBefore: null,
  };

  if (previousPageData && previousPageData.hasMore === false) {
    return null;
  }

  if (pageIndex === 0) return defaultGetChatHistoryParams;

  if (!previousPageData) return null;

  const firstChatFromPage = previousPageData.chats.at(-1);

  if (!firstChatFromPage) return null;

  return {
    ...defaultGetChatHistoryParams,
    endingBefore: firstChatFromPage.id,
  };
}

export function createChatHistoryPaginationKeyGetter(userId: string) {
  return (pageIndex: number, previousPageData: ChatHistory | null) =>
    getChatHistoryPaginationKey(userId, pageIndex, previousPageData);
}

async function getChatHistoryWithPagination({
  userId,
  limit,
  startingAfter,
  endingBefore,
}: GetChatHistoryWithPaginationParams) {
  const limitNumber = limit || 10;

  if (startingAfter && endingBefore) {
    return new ChatSDKError('bad_request:history', 'Invalid search parameters');
  }

  const chats = await getChatsByUserId({
    id: userId,
    limit: limitNumber,
    startingAfter,
    endingBefore,
  });

  return chats;
}

export const fetchChatHistory = async (
  params: GetChatHistoryWithPaginationParams
): Promise<ChatHistory> => {
  const result = await getChatHistoryWithPagination(params);

  if (result instanceof Error) {
    throw new ChatSDKError('bad_request:history', 'Failed to get chat history');
  }

  return result;
};
