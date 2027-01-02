import type { InitProgressReport, WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { ChatSDKError } from '@/lib/errors';
import type { ContextTokenizer } from './webllm-context-tokens';

export const WEBLLM_MODEL_F16 = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
export const WEBLLM_MODEL_F32 = 'Llama-3.2-1B-Instruct-q4f32_1-MLC';
export const WEBLLM_CONTEXT_LIMIT = 4_096;

export type DefaultModelId = typeof WEBLLM_MODEL_F16 | typeof WEBLLM_MODEL_F32;

let adapterPromise: Promise<GPUAdapter | null> | null = null;

function getAdapter(): Promise<GPUAdapter | null> {
  // The WebGPU types claim this always exists, but many browsers don't have it.
  const gpu: GPU | undefined = navigator.gpu;
  if (!gpu) return Promise.resolve(null);
  adapterPromise ??= gpu.requestAdapter().catch(() => null);
  return adapterPromise;
}

export async function hasWebGPU(): Promise<boolean> {
  return (await getAdapter()) !== null;
}

export async function pickDefaultModel(): Promise<DefaultModelId> {
  const adapter = await getAdapter();
  return adapter && adapter.features.has('shader-f16')
    ? WEBLLM_MODEL_F16
    : WEBLLM_MODEL_F32;
}

type ProgressListener = (report: InitProgressReport) => void;

const listeners = new Set<ProgressListener>();
const engines = new Map<string, Promise<WebWorkerMLCEngine>>();
const workers = new Map<string, Worker>();
const readyListeners = new Set<() => void>();
let loadedDefaultTokenizer: ContextTokenizer | undefined;

export function getLoadedDefaultTokenizer() {
  return loadedDefaultTokenizer;
}

export function subscribeToLoadedTokenizer(listener: () => void) {
  readyListeners.add(listener);
  return () => readyListeners.delete(listener);
}

export function onEngineProgress(listener: ProgressListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function getEngine(modelId?: string): Promise<WebWorkerMLCEngine> {
  if (modelId !== undefined) return loadEngine(modelId);
  const id = await pickDefaultModel();
  const loaded = await loadEngine(id);
  if (!loadedDefaultTokenizer) {
    loadedDefaultTokenizer = async text => (await loaded.tokenize(text)).length;
    readyListeners.forEach(listener => listener());
  }
  return loaded;
}

function loadEngine(id: string): Promise<WebWorkerMLCEngine> {
  let engine = engines.get(id);
  if (!engine) {
    const worker = new Worker(new URL('./webllm-worker.ts', import.meta.url), {
      type: 'module',
    });
    const loading = import('@mlc-ai/web-llm').then(
      ({ CreateWebWorkerMLCEngine }) =>
        CreateWebWorkerMLCEngine(worker, id, {
          initProgressCallback: report => listeners.forEach(l => l(report)),
        })
    );
    loading.catch(() => {
      if (engines.get(id) === loading) discardEngine(id);
    });
    engines.set(id, loading);
    workers.set(id, worker);
    engine = loading;
  }
  return engine;
}

function discardEngine(id: string) {
  workers.get(id)?.terminate();
  workers.delete(id);
  engines.delete(id);
}

export function discardEngines() {
  [...engines.keys()].forEach(discardEngine);
  if (loadedDefaultTokenizer) {
    loadedDefaultTokenizer = undefined;
    readyListeners.forEach(listener => listener());
  }
}

export function isDeviceLost(error: unknown): boolean {
  const text =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.includes('DeviceLostError') || text.includes('device was lost');
}

export function deviceLostError() {
  return new ChatSDKError({
    type: 'unavailable',
    surface: 'model',
    cause: 'The WebGPU device was lost',
  });
}

// A page in the back/forward cache keeps its worker, and with it the model in
// GPU memory, so the next page runs out of memory loading its own copy.
let releasedForPageHide = false;

window.addEventListener('pagehide', () => {
  if (!engines.size) return;
  discardEngines();
  releasedForPageHide = true;
});

window.addEventListener('pageshow', event => {
  if (event.persisted && releasedForPageHide) window.location.reload();
});
