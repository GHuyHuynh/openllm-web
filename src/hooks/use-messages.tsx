import { useState, useEffect } from 'react';
import { useScrollToBottom } from '@/hooks/use-scroll-to-bottom';
import type { ChatSnapshot } from '@/hooks/use-chat-session';
import type { ChatId } from '@/lib/ids';

export function useMessages({
  chatId,
  status,
}: {
  chatId: ChatId;
  status: ChatSnapshot['status'];
}) {
  const {
    containerRef,
    endRef,
    isAtBottom,
    scrollToBottom,
    onViewportEnter,
    onViewportLeave,
  } = useScrollToBottom();

  const [hasSentMessage, setHasSentMessage] = useState(false);

  if (status === 'submitted' && !hasSentMessage) setHasSentMessage(true);

  useEffect(() => {
    scrollToBottom('instant');
  }, [chatId, scrollToBottom]);

  return {
    containerRef,
    endRef,
    isAtBottom,
    scrollToBottom,
    onViewportEnter,
    onViewportLeave,
    hasSentMessage,
  };
}
