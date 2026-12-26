import { getPendingInference } from './webllm-inference-priority';

export type ContextTokenizer = (text: string) => Promise<number>;
const MAX_CACHED_TEXT_LENGTH = 64 * 1024;
const cachesByTokenizer = new WeakMap<
  ContextTokenizer,
  { counts: Map<string, Promise<number>>; length: number }
>();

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
  // The model worker also does the counting, so count only while it is idle.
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
  // A send may have started while the count was in flight.
  await waitForInference(signal);
  return result;
}
