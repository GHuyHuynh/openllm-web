import type { UIMessage, UIMessageChunk, ChatTransport } from 'ai';
import type {
  ChatCompletionChunk,
  ChatCompletionMessageParam,
  WebWorkerMLCEngine,
} from '@mlc-ai/web-llm';
import { ChatSDKError } from '@/lib/errors';
import {
  deviceLostError,
  discardEngines,
  getEngine,
  hasWebGPU,
  isDeviceLost,
} from './webllm-engine';
import { reserveInference } from './webllm-inference-priority';

type StreamingCallbacks = {
  onStreamingUpdate?: (messageId: string, content: string) => void;
  onStreamingEnd?: () => void;
};

type SendMessagesOptions = Parameters<
  ChatTransport<UIMessage>['sendMessages']
>[0];

function toCompletionMessage(message: UIMessage): ChatCompletionMessageParam {
  const { role } = message;
  const content = message.parts
    .filter(part => part.type === 'text')
    .map(part => part.text)
    .join('');

  switch (role) {
    case 'system':
      return { role, content };
    case 'user':
      return { role, content };
    case 'assistant':
      return { role, content };
    default: {
      const _exhaustive: never = role;
      return _exhaustive;
    }
  }
}

const inferenceQueues = new WeakMap<WebWorkerMLCEngine, Promise<void>>();

export class WebLLMChatTransport implements ChatTransport<UIMessage> {
  private model: string | undefined;
  private callbacks: StreamingCallbacks;

  constructor(options: { model?: string } & StreamingCallbacks = {}) {
    this.model = options.model;
    this.callbacks = options;
  }

  async sendMessages(
    options: SendMessagesOptions
  ): Promise<ReadableStream<UIMessageChunk>> {
    options.abortSignal?.throwIfAborted();
    const releaseInference = reserveInference();
    try {
      return await this.startStream({ options, releaseInference });
    } catch (error) {
      releaseInference();
      throw error;
    }
  }

  private async startStream({
    options,
    releaseInference,
  }: {
    options: SendMessagesOptions;
    releaseInference: () => void;
  }): Promise<ReadableStream<UIMessageChunk>> {
    const signal = options.abortSignal;
    const available = await hasWebGPU();
    signal?.throwIfAborted();
    if (!available) {
      throw new ChatSDKError({
        type: 'bad_request',
        surface: 'model',
        cause: 'WebGPU is not available',
      });
    }

    let engine: WebWorkerMLCEngine;
    let chunks: AsyncIterable<ChatCompletionChunk>;
    try {
      engine = await getEngine(this.model);
      signal?.throwIfAborted();
      chunks = await engine.chat.completions.create({
        messages: options.messages.map(toCompletionMessage),
        stream: true,
        ...options.body,
      });
    } catch (error) {
      if (!isDeviceLost(error)) throw error;
      discardEngines();
      throw deviceLostError();
    }
    const iterator = chunks[Symbol.asyncIterator]();
    let cancellationCleanup: Promise<void> | undefined;
    function cancelRequest() {
      // WebLLM's worker iterator owns this request; interruptGenerate is engine-wide.
      return (cancellationCleanup ??= Promise.resolve().then(async () => {
        await iterator.return?.();
      }));
    }

    if (signal?.aborted) {
      await cancelRequest();
      signal.throwIfAborted();
    }

    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    const { onStreamingUpdate, onStreamingEnd } = this.callbacks;

    return new ReadableStream<UIMessageChunk>({
      async start(controller) {
        // WebLLM acquires its model lock inside next(), too late to stop a waiter.
        const previous = inferenceQueues.get(engine);
        let releaseTurn = () => {};
        const turn = new Promise<void>(resolve => {
          releaseTurn = resolve;
        });
        inferenceQueues.set(engine, turn);

        const onAbort = () => {
          if (cancellationCleanup) return;
          // Close the UI stream now; iterator cleanup can wait for a pending worker read.
          void cancelRequest().catch(() => {});
          controller.close();
        };
        signal?.addEventListener('abort', onAbort);
        let started = false;
        let text = '';
        try {
          await previous;
          while (!cancellationCleanup) {
            const { done, value } = await iterator.next();
            if (done || cancellationCleanup) break;
            for (const choice of value.choices) {
              const delta = choice.delta.content;
              if (!delta) continue;
              if (!started) {
                controller.enqueue({ type: 'text-start', id });
                started = true;
              }
              text += delta;
              onStreamingUpdate?.(id, text);
              controller.enqueue({
                type: 'text-delta',
                id,
                delta,
              });
            }
          }
          if (started && !cancellationCleanup) {
            controller.enqueue({ type: 'text-end', id });
          }
        } catch (error) {
          if (isDeviceLost(error)) discardEngines();
          if (!cancellationCleanup) {
            controller.enqueue({
              type: 'error',
              errorText: error instanceof Error ? error.message : String(error),
            });
          }
        } finally {
          signal?.removeEventListener('abort', onAbort);
          if (cancellationCleanup) await cancellationCleanup.catch(() => {});
          releaseTurn();
          releaseInference();
          if (!cancellationCleanup) {
            onStreamingEnd?.();
            controller.close();
          }
        }
      },
      cancel: cancelRequest,
    });
  }

  async reconnectToStream(): Promise<ReadableStream<UIMessageChunk> | null> {
    return null;
  }
}
