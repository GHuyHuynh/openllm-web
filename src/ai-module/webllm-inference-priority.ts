const pendingInference = new Set<Promise<void>>();

export function getPendingInference() {
  if (pendingInference.size) return Promise.all(pendingInference);
}

export function reserveInference(signal?: AbortSignal) {
  if (signal?.aborted) return () => {};
  let resolve = () => {};
  const pending = new Promise<void>(done => {
    resolve = done;
  });
  pendingInference.add(pending);
  const release = () => {
    signal?.removeEventListener('abort', release);
    pendingInference.delete(pending);
    resolve();
  };
  signal?.addEventListener('abort', release, { once: true });
  return release;
}
