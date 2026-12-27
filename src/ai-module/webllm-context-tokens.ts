import { getPendingInference } from './webllm-inference-priority';

export type ContextTokenizer = (text: string) => Promise<number>;
const MAX_CACHED_TEXT_LENGTH = 64 * 1024;

class LeastRecentlyUsedCounts {
  private readonly counts = new Map<string, Promise<number>>();
  private textLength = 0;

  has(text: string) {
    return this.counts.has(text);
  }

  use(text: string) {
    const count = this.counts.get(text);
    if (count) {
      this.counts.delete(text);
      this.counts.set(text, count);
    }
    return count;
  }

  addIfFits(text: string, count: Promise<number>) {
    if (text.length > MAX_CACHED_TEXT_LENGTH) return;
    this.evictUntilFits(text);
    this.counts.set(text, count);
    this.textLength += text.length;
    void count.catch(() => {
      if (this.counts.get(text) === count) this.remove(text);
    });
  }

  private evictUntilFits(text: string) {
    for (const leastRecentlyUsed of this.counts.keys()) {
      if (this.textLength + text.length <= MAX_CACHED_TEXT_LENGTH) break;
      this.remove(leastRecentlyUsed);
    }
  }

  private remove(text: string) {
    this.counts.delete(text);
    this.textLength -= text.length;
  }
}

const cachesByTokenizer = new WeakMap<
  ContextTokenizer,
  LeastRecentlyUsedCounts
>();

function letNewSendsReserveInference() {
  return new Promise<void>(resolve => setTimeout(resolve, 0));
}

async function waitUntilInferenceIdle(signal: AbortSignal) {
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
    cache = new LeastRecentlyUsedCounts();
    cachesByTokenizer.set(tokenizer, cache);
  }
  if (!cache.has(text)) await letNewSendsReserveInference();
  await waitUntilInferenceIdle(signal);

  let count = cache.use(text);
  if (!count) {
    count = tokenizer(text);
    cache.addIfFits(text, count);
  }
  const result = await count;
  await waitUntilInferenceIdle(signal);
  return result;
}
