import type { DefaultModelId } from './webllm-engine';
import type { ContextTokenRequest } from './webllm-context-worker';
import { getPendingInference } from './webllm-inference-priority';

type ContextTokenizer = (text: string) => Promise<number>;
const MAX_CACHED_TEXT_LENGTH = 64 * 1024;
const cachesByTokenizer = new WeakMap<
  ContextTokenizer,
  { counts: Map<string, Promise<number>>; length: number }
>();

export function createContextTokenizer(modelId: DefaultModelId): ContextTokenizer {
  let worker: Worker | undefined;
  return async text => {
    // Encoding is synchronous in WebLLM. A dedicated worker keeps even an
    // already-dispatched count off the inference worker's queue.
    const target = (worker ??= new Worker(
      new URL('./webllm-context-worker.ts', import.meta.url),
      { type: 'module' }
    ));
    return new Promise<number>((resolve, reject) => {
      const { port1, port2 } = new MessageChannel();
      const cleanUp = () => {
        target.removeEventListener('error', onWorkerError);
        port1.close();
      };
      const onWorkerError = () => {
        cleanUp();
        target.terminate();
        worker = undefined;
        reject(new Error('Context tokenizer worker failed'));
      };
      target.addEventListener('error', onWorkerError);
      port1.onmessage = ({ data }: MessageEvent<unknown>) => {
        cleanUp();
        if (typeof data === 'number') resolve(data);
        else reject(new Error('Context token count unavailable'));
      };
      const message: ContextTokenRequest = { modelId, text };
      try {
        target.postMessage(message, [port2]);
      } catch (error) {
        cleanUp();
        port2.close();
        reject(error);
      }
    });
  };
}

async function waitForInference(signal: AbortSignal) {
  for (
    let pending = getPendingInference();
    pending;
    pending = getPendingInference()
  ) {
    signal.throwIfAborted();
    await pending;
  }
  signal.throwIfAborted();
}

export async function countContextTokens({
  tokenizer,
  text,
  signal,
}: {
  tokenizer: ContextTokenizer;
  text: string;
  signal: AbortSignal;
}): Promise<number> {
  signal.throwIfAborted();
  let cache = cachesByTokenizer.get(tokenizer);
  if (!cache) {
    cache = { counts: new Map(), length: 0 };
    cachesByTokenizer.set(tokenizer, cache);
  }
  const { counts } = cache;
  // Let sends register first, and keep showing estimates through the reply.
  if (!counts.has(text)) await new Promise(resolve => setTimeout(resolve, 0));
  await waitForInference(signal);
  signal.throwIfAborted();

  const shared = counts.get(text);
  const count = shared ?? tokenizer(text);
  if (shared) {
    counts.delete(text);
    counts.set(text, shared);
  } else if (text.length <= MAX_CACHED_TEXT_LENGTH) {
    // Map order is least-recently used first. Oversized messages are countable,
    // but never displace the entire cache or leave their text there.
    for (const oldest of counts.keys()) {
      if (cache.length + text.length <= MAX_CACHED_TEXT_LENGTH) break;
      counts.delete(oldest);
      cache.length -= oldest.length;
    }
    counts.set(text, count);
    cache.length += text.length;
    void count.catch(() => {
      if (counts.get(text) === count) {
        counts.delete(text);
        cache.length -= text.length;
      }
    });
  }
  const result = await count;
  // A send may have started while the isolated count was in flight.
  await waitForInference(signal);
  return result;
}
