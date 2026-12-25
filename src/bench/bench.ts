import {
  getEngine,
  onEngineProgress,
  hasWebGPU,
  WEBLLM_MODEL_F16,
} from '@/ai-module/webllm-engine';
import { WebLLMChatTransport } from '@/ai-module/webllm-transport';
import type { CompletionUsage } from '@mlc-ai/web-llm';
import prompts from './prompts.json';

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

type TransportCheck = { chunkTypes: string[]; deltasBeforeClose: number };

type Summary = Record<
  'medianTTFT' | 'p90TTFT' | 'medianDecodeTokPerSec' | 'minDecodeTokPerSec',
  number | undefined
>;

type BenchReport = { model: string; ua: string; rows: Row[] } & (
  | { kind: 'running'; done: false }
  | {
      kind: 'finished';
      done: true;
      loadSeconds: number;
      transport: TransportCheck;
      summary: Summary;
    }
  | { kind: 'failed'; done: true; error: string }
);

declare global {
  interface Window {
    __bench: BenchReport;
  }
}

const params = new URLSearchParams(location.search);
const model = params.get('model') ?? WEBLLM_MODEL_F16;
const n = Number(params.get('n') ?? prompts.length);

function getElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`bench.html has no #${id} element`);
  return element;
}

const statusEl = getElement('status');
const out = getElement('out');
const status = (s: string) => (statusEl.textContent = s);

const base = { model, ua: navigator.userAgent, rows: new Array<Row>() };
window.__bench = { ...base, kind: 'running', done: false };

async function run() {
  if (!(await hasWebGPU())) throw new Error('no WebGPU adapter');

  onEngineProgress(r => status(r.text));
  const t0 = performance.now();
  const engine = await getEngine(model);
  const loadSeconds = (performance.now() - t0) / 1000;
  await engine.chat.completions.create({
    messages: [{ role: 'user', content: 'Hi' }],
    max_tokens: 8,
    temperature: 0,
  });

  for (const [i, prompt] of prompts.slice(0, n).entries()) {
    status(`prompt ${i + 1}/${n}`);
    const start = performance.now();
    let ttft = 0;
    let text = '';
    let usage: CompletionUsage | undefined;
    const stream = await engine.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0,
      max_tokens: 256,
    });
    for await (const c of stream) {
      const d = c.choices[0]?.delta.content;
      if (d) {
        if (!ttft) ttft = (performance.now() - start) / 1000;
        text += d;
      }
      if (c.usage) usage = c.usage;
    }
    if (!usage) throw new Error(`prompt ${i + 1} returned no usage`);
    const row: Row = {
      i,
      prompt,
      text,
      ttft,
      totalSeconds: (performance.now() - start) / 1000,
      completionTokens: usage.completion_tokens,
      decodeTokPerSec: usage.extra.decode_tokens_per_s,
      prefillTokPerSec: usage.extra.prefill_tokens_per_s,
    };
    base.rows.push(row);
    out.textContent = JSON.stringify(row) + '\n' + out.textContent;
  }

  const transport = await checkTransport();
  const summary = summarize(base.rows);
  window.__bench = {
    ...base,
    kind: 'finished',
    done: true,
    loadSeconds,
    transport,
    summary,
  };
  status('done ' + JSON.stringify(summary));
}

async function checkTransport(): Promise<TransportCheck> {
  const ac = new AbortController();
  const s = await new WebLLMChatTransport({ model }).sendMessages({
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
    ],
  });
  const chunkTypes: string[] = [];
  const reader = s.getReader();
  let deltas = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!chunkTypes.includes(value.type)) chunkTypes.push(value.type);
    if (value.type === 'text-delta' && ++deltas === 5) ac.abort();
  }
  return { chunkTypes, deltasBeforeClose: deltas };
}

function summarize(rows: Row[]): Summary {
  const ttfts = rows.map(r => r.ttft).sort((a, b) => a - b);
  const tps = rows.map(r => r.decodeTokPerSec).sort((a, b) => a - b);
  return {
    medianTTFT: ttfts[Math.floor(ttfts.length / 2)],
    p90TTFT: ttfts[Math.floor(ttfts.length * 0.9)],
    medianDecodeTokPerSec: tps[Math.floor(tps.length / 2)],
    minDecodeTokPerSec: tps[0],
  };
}

run().catch((error: unknown) => {
  window.__bench = {
    ...base,
    kind: 'failed',
    done: true,
    error:
      error instanceof Error ? (error.stack ?? String(error)) : String(error),
  };
  status('error: ' + error);
});
