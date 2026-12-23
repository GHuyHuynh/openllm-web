import type {
  UIMessage,
  UIMessageChunk,
  ChatRequestOptions,
  ChatTransport,
} from 'ai';
import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { ChatSDKError } from '@/lib/errors';
import { getEngine, hasWebGPU } from './webllm-engine';

type StreamingCallbacks = {
  onStreamingUpdate?: (messageId: string, content: string) => void;
  onStreamingEnd?: () => void;
};

const inferenceQueues = new WeakMap<WebWorkerMLCEngine, Promise<void>>();

export class WebLLMChatTransport implements ChatTransport<UIMessage> {
  private model: string | undefined;
  private callbacks: StreamingCallbacks;

  constructor(options: { model?: string } & StreamingCallbacks = {}) {
    this.model = options.model;
    this.callbacks = options;
  }

  async sendMessages(
    options: {
      trigger: 'submit-message' | 'regenerate-message';
      chatId: string;
      messageId: string | undefined;
      messages: UIMessage[];
      abortSignal: AbortSignal | undefined;
    } & ChatRequestOptions
  ): Promise<ReadableStream<UIMessageChunk>> {
    const signal = options.abortSignal;
    signal?.throwIfAborted();
    const available = await hasWebGPU();
    signal?.throwIfAborted();
    if (!available) {
      throw new ChatSDKError('bad_request:model', 'WebGPU is not available');
    }

    // Model loading is shared and can continue after a request is stopped.
    const engine = await getEngine(this.model);
    signal?.throwIfAborted();
    const messages = options.messages.map(m => ({
      role: m.role,
      content: m.parts
        .filter(p => p.type === 'text')
        .map(p => p.text)
        .join(''),
    }));

    const chunks = await engine.chat.completions.create({
      messages: messages as never,
      stream: true,
      ...(options.body as object),
    });
    const iterator = chunks[Symbol.asyncIterator]();
    let cancellation: Promise<void> | undefined;
    function cancelRequest() {
      // WebLLM's worker iterator owns this request; interruptGenerate is engine-wide.
      return (cancellation ??= Promise.resolve().then(async () => {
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
        let releaseTurn!: () => void;
        const turn = new Promise<void>(resolve => {
          releaseTurn = resolve;
        });
        inferenceQueues.set(engine, turn);

        const onAbort = () => {
          if (cancellation) return;
          // Close the UI stream now; iterator cleanup can wait for a pending worker read.
          void cancelRequest().catch(() => {});
          controller.close();
        };
        signal?.addEventListener('abort', onAbort);
        let started = false;
        let text = '';
        try {
          await previous;
          while (!cancellation) {
            const { done, value } = await iterator.next();
            if (done || cancellation) break;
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
          if (started && !cancellation) {
            controller.enqueue({ type: 'text-end', id });
          }
        } catch (error) {
          if (!cancellation) {
            controller.enqueue({
              type: 'error',
              errorText: (error as Error).message,
            });
          }
        } finally {
          signal?.removeEventListener('abort', onAbort);
          // Keep the turn until an aborted iterator has released the worker lock.
          if (cancellation) await cancellation.catch(() => {});
          releaseTurn();
          if (!cancellation) {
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
