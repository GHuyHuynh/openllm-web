import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Load the real transport with a controlled engine, without downloading a model.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './webllm-engine') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const hasWebGPU = async () => true; export const getEngine = async () => globalThis.testWebLLMEngine;',
      };
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { WebLLMChatTransport } = await import('../src/ai-module/webllm-transport.ts');

function send(chatId, abortSignal) {
  return new WebLLMChatTransport().sendMessages({
    trigger: 'submit-message',
    chatId,
    messageId: chatId,
    messages: [{ id: chatId, role: 'user', parts: [{ type: 'text', text: chatId }] }],
    abortSignal,
  });
}

const chunk = content => ({ choices: [{ delta: { content } }] });

test('Stop closes a queued request without interrupting the active request', { timeout: 3000 }, async () => {
  const finishActive = Promise.withResolvers();
  const activeWaiting = Promise.withResolvers();
  const queuedWaiting = Promise.withResolvers();
  const queuedReturned = Promise.withResolvers();
  let interrupts = 0;
  const requests = [
    (async function* () {
      yield chunk('first');
      activeWaiting.resolve();
      await finishActive.promise;
      if (!interrupts) yield chunk(' last');
    })(),
    (async function* () {
      try {
        queuedWaiting.resolve();
        await finishActive.promise;
        yield chunk('late');
      } finally {
        queuedReturned.resolve();
      }
    })(),
  ];
  globalThis.testWebLLMEngine = {
    chat: { completions: { create: async () => requests.shift() } },
    interruptGenerate() { interrupts++; },
  };

  const active = await send('active');
  await activeWaiting.promise;
  const controller = new AbortController();
  const queued = (await send('queued', controller.signal)).getReader();
  await queuedWaiting.promise;
  controller.abort();
  assert.equal(interrupts, 0);
  assert.equal((await queued.read()).done, true);

  finishActive.resolve();
  await queuedReturned.promise;
  const text = [];
  for await (const data of active) {
    if (data.type === 'text-delta') text.push(data.delta);
  }
  assert.deepEqual(text, ['first', ' last']);
});

test('an unstopped iteration failure after text emits an error, not text-end', async () => {
  globalThis.testWebLLMEngine = {
    chat: {
      completions: {
        async *create() {
          yield chunk('incomplete');
          throw new Error('worker failed');
        },
      },
    },
  };
  const chunks = [];
  for await (const data of await send('failed')) {
    const { id: _id, ...payload } = data;
    chunks.push(payload);
  }
  assert.deepEqual(chunks, [
    { type: 'text-start' },
    { type: 'text-delta', delta: 'incomplete' },
    { type: 'error', errorText: 'worker failed' },
  ]);
});
