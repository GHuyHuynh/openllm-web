import { z } from 'zod';
import type { UIDataTypes, UIMessage } from 'ai';

export type ChatTools = Record<never, never>;

export const messageMetadataSchema = z.object({
  createdAt: z.string(),
});

export type MessageMetadata = z.infer<typeof messageMetadataSchema>;

export type ChatMessage = UIMessage<MessageMetadata, UIDataTypes, ChatTools>;

export type SendChatMessage = (message: ChatMessage) => Promise<void>;
