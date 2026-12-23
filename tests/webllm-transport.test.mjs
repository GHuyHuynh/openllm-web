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
      [Symbol.asyncIterator]() { return this; },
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
    (async function* () { yield chunk('follow-up'); })(),
  ];
  globalThis.testWebLLMEngine = {
    chat: { completions: { create: async () => requests.shift() } },
    interruptGenerate() { interrupts++; },
  };

  const active = await send('active');
  await activeWaiting.promise;
  const controller = new AbortController();
  const queued = (await send('queued', controller.signal)).getReader();
  controller.abort();
  assert.equal((await queued.read()).done, true);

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

  assert.deepEqual(await deltas(active), ['first', ' last']);
  assert.deepEqual(await deltas(followUp), ['follow-up']);
  assert.equal(interrupts, 0);
  assert.equal(queuedReads, 0, 'the stopped waiter must never call next()');
});
