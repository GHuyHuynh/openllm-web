import { expect, mock, test } from 'bun:test';

// Load the real transport with a controlled engine, without downloading a model.
mock.module('../src/ai-module/webllm-engine', () => ({
  hasWebGPU: async () => true,
  getEngine: async () => globalThis.testWebLLMEngine,
}));
const { WebLLMChatTransport } =
  await import('../src/ai-module/webllm-transport.ts');

function send(chatId, abortSignal) {
  return new WebLLMChatTransport().sendMessages({
    trigger: 'submit-message',
    chatId,
    messageId: chatId,
    messages: [
      { id: chatId, role: 'user', parts: [{ type: 'text', text: chatId }] },
    ],
    abortSignal,
  });
}

const chunk = content => ({ choices: [{ delta: { content } }] });

test('Stop closes a queued request without interrupting the active request', async () => {
  const finishActive = Promise.withResolvers();
  const activeWaiting = Promise.withResolvers();
  const queuedReturned = Promise.withResolvers();
  let queuedReads = 0;
  let interrupts = 0;
  const requests = [
    (async function* () {
      yield chunk('first');
      activeWaiting.resolve();
      await finishActive.promise;
      if (!interrupts) yield chunk(' last');
    })(),
    {
      [Symbol.asyncIterator]() {
        return this;
      },
      async next() {
        queuedReads++;
        // Model locking is inside the worker's next(); once called, it can
        // start inference after the active request finishes despite Stop.
        await finishActive.promise;
        return { done: false, value: chunk('late') };
      },
      async return() {
        queuedReturned.resolve();
        return { done: true };
      },
    },
    (async function* () {
      yield chunk('follow-up');
    })(),
  ];
  globalThis.testWebLLMEngine = {
    chat: { completions: { create: async () => requests.shift() } },
    interruptGenerate() {
      interrupts++;
    },
  };

  const active = await send('active');
  await activeWaiting.promise;
  const controller = new AbortController();
  const queued = (await send('queued', controller.signal)).getReader();
  controller.abort();
  expect((await queued.read()).done).toBe(true);

  const followUp = await send('follow-up');
  finishActive.resolve();
  await queuedReturned.promise;

  async function deltas(stream) {
    const text = [];
    for await (const data of stream) {
      if (data.type === 'text-delta') text.push(data.delta);
    }
    return text;
  }

  expect(await deltas(active)).toEqual(['first', ' last']);
  expect(await deltas(followUp)).toEqual(['follow-up']);
  expect(interrupts).toBe(0);
  expect(queuedReads, 'the stopped waiter must never call next()').toBe(0);
}, 3000);
