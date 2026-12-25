import { Tokenizer } from '@mlc-ai/web-tokenizers';
import type { DefaultModelId } from './webllm-engine';

export type ContextTokenRequest = { modelId: DefaultModelId; text: string };

let tokenizer: Promise<Tokenizer> | undefined;

async function loadTokenizer(modelId: DefaultModelId) {
  // Match the default WebLLM 0.2.89 CacheStorage key. Never fetch on a miss.
  const url = `https://huggingface.co/mlc-ai/${modelId}/resolve/main/tokenizer.json`;
  const response = await caches.match(url, { cacheName: 'webllm/model' });
  if (!response) throw new Error('Model tokenizer is not cached');
  return Tokenizer.fromJSON(await response.arrayBuffer());
}

self.onmessage = async ({ data, ports }: MessageEvent<ContextTokenRequest>) => {
  const [reply] = ports;
  if (!reply) return;
  try {
    tokenizer ??= loadTokenizer(data.modelId).catch(error => {
      tokenizer = undefined;
      throw error;
    });
    reply.postMessage((await tokenizer).encode(data.text).length);
  } catch {
    reply.postMessage(null);
  } finally {
    reply.close();
  }
};
