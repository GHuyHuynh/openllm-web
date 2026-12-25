import { ChatSDKError } from '@/lib/errors';

// Stored in the message text, so saved chats depend on this exact marker.
const ERROR_MARKER = '[ERROR_MESSAGE]';

export function isErrorText(text: string): boolean {
  return text.startsWith(ERROR_MARKER);
}

export function getDisplayText(text: string): string {
  return isErrorText(text) ? text.replace(`${ERROR_MARKER} `, '') : text;
}

type ReplyFailure =
  | { kind: 'service'; error: ChatSDKError }
  | { kind: 'connection'; error: unknown };

export function toReplyFailure(error: unknown): ReplyFailure {
  return error instanceof ChatSDKError
    ? { kind: 'service', error }
    : { kind: 'connection', error };
}

export function describeReplyFailure(failure: ReplyFailure): {
  reply: string;
  toast: string;
} {
  switch (failure.kind) {
    case 'service':
      return {
        reply: `${ERROR_MARKER} **Service Error**\n\n${failure.error.message}\n\n**What you can do:**\n\n- Check your model configuration\n- Try again in a few moments\n- [Contact us](/contact) if the issue persists\n\nWe apologize for the inconvenience and are here to help resolve this issue.`,
        toast: failure.error.message,
      };
    case 'connection':
      return {
        reply: `${ERROR_MARKER} **Connection Error**\n\nFailed to send your message. This may be due to a temporary connectivity issue.\n\n**What you can do:**\n\n- Check your internet connection\n- Verify your model configuration\n- Try sending your message again\n- [Contact us](/contact) if the issue persists\n\nWe apologize for the inconvenience and are here to help resolve this issue.`,
        toast: 'Failed to send message. Please try again.',
      };
    default: {
      const _exhaustive: never = failure;
      return _exhaustive;
    }
  }
}
