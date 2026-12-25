import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { getPendingInference } from './webllm-inference-priority';

const countsByEngine = new WeakMap<
  WebWorkerMLCEngine,
  Map<string, Promise<number>>
>();

export async function countContextTokens({
  engine,
  text,
  signal,
}: {
  engine: WebWorkerMLCEngine;
  text: string;
  signal: AbortSignal;
}): Promise<number> {
  signal.throwIfAborted();
  let counts = countsByEngine.get(engine);
  if (!counts) {
    counts = new Map();
    countsByEngine.set(engine, counts);
  }
  // Let sends register first. Keep the estimate until the send has finished,
  // including time spent saving before either transport begins.
  if (!counts.has(text)) await new Promise(resolve => setTimeout(resolve, 0));
  for (
    let pending = getPendingInference();
    pending;
    pending = getPendingInference()
  ) {
    signal.throwIfAborted();
    await pending;
  }
  signal.throwIfAborted();

  const shared = counts.get(text);
  if (shared) return shared;
  const count = engine
    .tokenize(text)
    .then(tokens => tokens.length)
    .catch(error => {
      counts.delete(text);
      throw error;
    });
  counts.set(text, count);
  return count;
}
