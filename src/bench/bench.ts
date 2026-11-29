import {
  getEngine,
  onEngineProgress,
  hasWebGPU,
} from '@/ai-module/webllm-engine';
import { WebLLMChatTransport } from '@/ai-module/webllm-transport';
import type { CompletionUsage } from '@mlc-ai/web-llm';
import prompts from './prompts.json';

const params = new URLSearchParams(location.search);
const model = params.get('model') ?? 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
const n = Number(params.get('n') ?? prompts.length);
const statusEl = document.getElementById('status')!;
const out = document.getElementById('out')!;
const status = (s: string) => (statusEl.textContent = s);

type Row = {
  i: number;
  prompt: string;
  text: string;
  ttft: number;
  totalSeconds: number;
  completionTokens: number;
  decodeTokPerSec: number;
  prefillTokPerSec: number;
};

const result: Record<string, unknown> & { rows: Row[] } = {
  model,
  ua: navigator.userAgent,
  done: false,
  rows: [],
};
(window as unknown as { __bench: typeof result }).__bench = result;

async function run() {
  result.webgpu = await hasWebGPU();
  if (!result.webgpu) throw new Error('no WebGPU adapter');

  onEngineProgress(r => status(r.text));
  const t0 = performance.now();
  const engine = await getEngine(model);
  result.loadSeconds = (performance.now() - t0) / 1000;
  await engine.chat.completions.create({
    messages: [{ role: 'user', content: 'Hi' }],
    max_tokens: 8,
    temperature: 0,
  });

  for (let i = 0; i < n; i++) {
    status(`prompt ${i + 1}/${n}`);
    const start = performance.now();
    let ttft = 0;
    let text = '';
    let usage: CompletionUsage | undefined;
    const stream = await engine.chat.completions.create({
      messages: [{ role: 'user', content: prompts[i] }],
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0,
      max_tokens: 256,
    });
    for await (const c of stream) {
      const d = c.choices.length ? c.choices[0].delta.content : null;
      if (d) {
        if (!ttft) ttft = (performance.now() - start) / 1000;
        text += d;
      }
      if (c.usage) usage = c.usage;
    }
    result.rows.push({
      i,
      prompt: prompts[i],
      text,
      ttft,
      totalSeconds: (performance.now() - start) / 1000,
      completionTokens: usage!.completion_tokens,
      decodeTokPerSec: usage!.extra.decode_tokens_per_s,
      prefillTokPerSec: usage!.extra.prefill_tokens_per_s,
    });
    out.textContent =
      JSON.stringify(result.rows.at(-1)) + '\n' + out.textContent;
  }
  const transport = new WebLLMChatTransport({ model });
  const ac = new AbortController();
  const s = await transport.sendMessages({
    trigger: 'submit-message',
    chatId: 'bench',
    messageId: 'x',
    abortSignal: ac.signal,
    messages: [
      {
        id: '1',
        role: 'user',
        parts: [{ type: 'text', text: 'Count from 1 to 50.' }],
      },
    ] as never,
  });
  const types: string[] = [];
  const reader = s.getReader();
  let deltas = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!types.includes(value.type)) types.push(value.type);
    if (value.type === 'text-delta' && ++deltas === 5) ac.abort();
  }
  result.transport = { chunkTypes: types, deltasBeforeClose: deltas };

  const ttfts = result.rows.map(r => r.ttft).sort((a, b) => a - b);
  const tps = result.rows.map(r => r.decodeTokPerSec).sort((a, b) => a - b);
  const med = (a: number[]) => a[Math.floor(a.length / 2)];
  result.summary = {
    medianTTFT: med(ttfts),
    p90TTFT: ttfts[Math.floor(ttfts.length * 0.9)],
    medianDecodeTokPerSec: med(tps),
    minDecodeTokPerSec: tps[0],
  };
  result.done = true;
  status('done ' + JSON.stringify(result.summary));
}

run().catch((e: Error) => {
  result.error = String(e.stack ?? e);
  result.done = true;
  status('error: ' + e);
});
