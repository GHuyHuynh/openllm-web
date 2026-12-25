import type { InitProgressReport, WebWorkerMLCEngine } from '@mlc-ai/web-llm';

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
const readyListeners = new Set<() => void>();
let loadedDefaultEngine: WebWorkerMLCEngine | undefined;

export function getLoadedDefaultEngine() {
  return loadedDefaultEngine;
}

export function subscribeToLoadedEngine(listener: () => void) {
  readyListeners.add(listener);
  return () => readyListeners.delete(listener);
}

export function onEngineProgress(listener: ProgressListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function getEngine(modelId?: string): Promise<WebWorkerMLCEngine> {
  const id = modelId ?? (await pickDefaultModel());
  let engine = engines.get(id);
  if (!engine) {
    const worker = new Worker(new URL('./webllm-worker.ts', import.meta.url), {
      type: 'module',
    });
    engine = import('@mlc-ai/web-llm').then(({ CreateWebWorkerMLCEngine }) =>
      CreateWebWorkerMLCEngine(worker, id, {
        initProgressCallback: report => listeners.forEach(l => l(report)),
      })
    );
    engine.catch(() => {
      engines.delete(id);
      worker.terminate();
    });
    engines.set(id, engine);
  }
  const loaded = await engine;
  if (!modelId && loadedDefaultEngine !== loaded) {
    loadedDefaultEngine = loaded;
    readyListeners.forEach(listener => listener());
  }
  return loaded;
}
