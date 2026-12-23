import { useCallback, useSyncExternalStore } from 'react';
import type { ChatMessage } from '@/lib/types';

export type ChatSnapshot = {
  messages: ChatMessage[];
  contextMessages: ChatMessage[];
  status: 'ready' | 'submitted' | 'streaming';
};

type ChatRequest = {
  controller: AbortController;
  saving: boolean;
};

const sessions = new Map<string, ChatSession>();

class ChatSession {
  snapshot?: ChatSnapshot;
  request?: ChatRequest;
  private listeners = new Set<() => void>();

  private readonly id: string;

  constructor(id: string) {
    this.id = id;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      this.releaseIfIdle();
    };
  }

  update(messages: ChatMessage[], status: ChatSnapshot['status']) {
    // Count the sent text now, but wait for streaming to finish before counting the reply.
    const contextMessages =
      status === 'streaming'
        ? (this.snapshot?.contextMessages ?? messages)
        : messages;
    this.snapshot = { messages, contextMessages, status };
    this.listeners.forEach(listener => listener());
  }

  finish(request: ChatRequest, messages = this.snapshot?.messages) {
    if (this.request !== request) return;
    this.request = undefined;
    if (messages) this.update(messages, 'ready');
    this.releaseIfIdle();
  }

  private releaseIfIdle() {
    if (!this.request && !this.listeners.size) sessions.delete(this.id);
  }
}

export function getChatSession(id: string) {
  let session = sessions.get(id);
  if (!session) {
    session = new ChatSession(id);
    sessions.set(id, session);
  }
  return session;
}

// Subscribe in the route before its database read, so a send that finishes
// while reopening a chat can't leave the view with a stale message list.
export function useChatSession(id: string) {
  const subscribe = useCallback(
    (listener: () => void) => getChatSession(id).subscribe(listener),
    [id]
  );
  const getSnapshot = useCallback(() => sessions.get(id)?.snapshot, [id]);
  return useSyncExternalStore(subscribe, getSnapshot);
}
