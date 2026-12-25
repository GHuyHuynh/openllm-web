import { useCallback, useSyncExternalStore } from 'react';
import type { ChatId } from '@/lib/ids';
import type { ChatMessage } from '@/lib/types';
import { reserveInference } from '@/ai-module/webllm-inference-priority';

export type ChatSnapshot = {
  messages: ChatMessage[];
  contextMessages: ChatMessage[];
  status: 'ready' | 'submitted' | 'streaming';
};

type ChatRequest = {
  controller: AbortController;
  saving: boolean;
};

const sessions = new Map<ChatId, ChatSession>();

class ChatSession {
  snapshot?: ChatSnapshot;
  private activeRequest?: { request: ChatRequest; releaseInference: () => void };
  private listeners = new Set<() => void>();

  private readonly id: ChatId;

  constructor(id: ChatId) {
    this.id = id;
  }

  get request() {
    return this.activeRequest?.request;
  }

  set request(request: ChatRequest | undefined) {
    this.activeRequest?.releaseInference();
    // Reserve before publishing the submitted text, including while saving the
    // message or title. Stop releases this reservation, not the transport's.
    this.activeRequest = request && {
      request,
      releaseInference: reserveInference(request.controller.signal),
    };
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

export function getChatSession(id: ChatId) {
  let session = sessions.get(id);
  if (!session) {
    session = new ChatSession(id);
    sessions.set(id, session);
  }
  return session;
}

export function useChatSession(id: ChatId) {
  const subscribe = useCallback(
    (listener: () => void) => getChatSession(id).subscribe(listener),
    [id]
  );
  const getSnapshot = useCallback(() => sessions.get(id)?.snapshot, [id]);
  return useSyncExternalStore(subscribe, getSnapshot);
}
