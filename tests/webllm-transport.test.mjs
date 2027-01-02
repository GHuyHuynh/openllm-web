import { expect, mock, test } from 'bun:test';

// Load the real transport with a controlled engine, without downloading a model.
mock.module('../src/ai-module/webllm-engine', () => ({
  hasWebGPU: async () => true,
  getEngine: async () => globalThis.testWebLLMEngine,
}));
const { WebLLMChatTransport } =
  await import('../src/ai-module/webllm-transport.ts');
const { countContextTokens } =
  await import('../src/ai-module/webllm-context-tokens.ts');
const { getChatSession } = await import('../src/hooks/use-chat-session.ts');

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

test('Context reuses unchanged text and evicts old text by size', async () => {
  const tokenizer = mock(async text => text.length);
  const signal = new AbortController().signal;
  const first = 'a'.repeat(24 * 1024);
  const second = 'b'.repeat(24 * 1024);
  const third = 'c'.repeat(24 * 1024);
  const oversized = 'd'.repeat(128 * 1024);
  const count = text => countContextTokens({ tokenizer, text, signal });

  expect(await count(first)).toBe(first.length);
  await count(second);
  await count(first); // Still cached, and now more recent than second.
  expect(tokenizer).toHaveBeenCalledTimes(2);
  await count(third); // Cannot keep all three strings.
  await count(first);
  expect(tokenizer).toHaveBeenCalledTimes(3);
  await count(second);
  expect(tokenizer).toHaveBeenCalledTimes(4);
  expect(await count(oversized)).toBe(oversized.length);
  await count(oversized);
  await count(second);
  expect(tokenizer).toHaveBeenCalledTimes(6);
});

test('a send does not wait for an earlier count, and later counts wait for it', async () => {
  const counting = Promise.withResolvers();
  const finishReply = Promise.withResolvers();
  const tokenizer = mock(text =>
    text === 'Earlier count' ? counting.promise : Promise.resolve(1)
  );
  globalThis.testWebLLMEngine = {
    chat: {
      completions: {
        async *create() {
          yield chunk('reply');
          await finishReply.promise;
        },
      },
    },
  };
  const signal = new AbortController().signal;
  const earlier = countContextTokens({
    tokenizer,
    text: 'Earlier count',
    signal,
  });
  await Bun.sleep(5);
  expect(tokenizer).toHaveBeenCalledTimes(1);

  const reader = (await send('later send')).getReader();
  let part;
  do part = (await reader.read()).value;
  while (part.type !== 'text-delta');
  expect(part.delta).toBe('reply');

  const later = countContextTokens({ tokenizer, text: 'Later count', signal });
  counting.resolve(2);
  await Bun.sleep(10);
  expect(tokenizer).toHaveBeenCalledTimes(1);
  finishReply.resolve();
  while (!(await reader.read()).done);
  expect(await earlier).toBe(2);
  expect(await later).toBe(1);
}, 3000);

test('Context cache misses wait for starting and queued inference', async () => {
  const creating = Promise.withResolvers();
  const streaming = Promise.withResolvers();
  const finishActive = Promise.withResolvers();
  const queuedStreaming = Promise.withResolvers();
  const finishQueued = Promise.withResolvers();
  const tokenize = mock(async () => 1);
  const engine = {
    chat: {
      completions: {
        async create({ messages }) {
          if (messages[0].content === 'active') {
            await creating.promise;
            return (async function* () {
              streaming.resolve();
              await finishActive.promise;
              yield chunk('first');
            })();
          }
          return (async function* () {
            queuedStreaming.resolve();
            await finishQueued.promise;
            yield chunk('second');
          })();
        },
      },
    },
  };
  globalThis.testWebLLMEngine = engine;
  const signal = new AbortController().signal;
  const abandoned = new AbortController();
  // A send starting in the same turn as the count must get priority.
  const count = countContextTokens({
    tokenizer: tokenize,
    text: 'current',
    signal,
  });
  const discarded = countContextTokens({
    tokenizer: tokenize,
    text: 'old',
    signal: abandoned.signal,
  }).catch(error => error);
  const active = send('active');
  try {
    await Bun.sleep(10);
    expect(tokenize).not.toHaveBeenCalled();
    creating.resolve();
    await streaming.promise;
    await send('queued');
    abandoned.abort();
    finishActive.resolve();
    await queuedStreaming.promise;
    expect(tokenize).not.toHaveBeenCalled();
    finishQueued.resolve();
    expect(await count).toBe(1);
    expect(await discarded).toBe(abandoned.signal.reason);
    expect(tokenize).toHaveBeenCalledTimes(1);
    expect(tokenize).toHaveBeenCalledWith('current');
  } finally {
    creating.resolve();
    finishActive.resolve();
    finishQueued.resolve();
    await active;
  }
});

test('Context waits from submit through delayed user and title writes', async () => {
  const userWrite = Promise.withResolvers();
  const titleWrite = Promise.withResolvers();
  const savingTitle = Promise.withResolvers();
  const tokenize = mock(async () => 1);
  const engine = {
    chat: {
      completions: {
        async *create() {
          yield chunk('text');
        },
      },
    },
  };
  globalThis.testWebLLMEngine = engine;
  const session = getChatSession('delayed-writes');
  const request = { controller: new AbortController(), saving: true };
  const text = 'New message';
  const signal = new AbortController().signal;
  await countContextTokens({
    tokenizer: tokenize,
    text: 'Previous message',
    signal,
  });
  tokenize.mockClear();
  session.request = request;
  session.update(
    [{ id: 'message', role: 'user', parts: [{ type: 'text', text }] }],
    'submitted'
  );

  const run = (async () => {
    try {
      await userWrite.promise;
      request.saving = false;
      await Array.fromAsync(await send('title', request.controller.signal));
      savingTitle.resolve();
      await titleWrite.promise;
      await Array.fromAsync(await send('reply', request.controller.signal));
    } finally {
      session.finish(request);
    }
  })();

  const count = countContextTokens({ tokenizer: tokenize, text, signal });
  let cachedCount;
  const cached = countContextTokens({
    tokenizer: tokenize,
    text: 'Previous message',
    signal,
  }).then(value => {
    cachedCount = value;
  });
  try {
    await Bun.sleep(10);
    expect(tokenize).not.toHaveBeenCalled();
    expect(cachedCount).toBeUndefined();
    userWrite.resolve();
    await savingTitle.promise;
    await Bun.sleep(10);
    expect(tokenize).not.toHaveBeenCalled();
    expect(cachedCount).toBeUndefined();
    titleWrite.resolve();
    expect(await count).toBe(1);
    await cached;
    expect(cachedCount).toBe(1);
    expect(tokenize).toHaveBeenCalledTimes(1);
    expect(session.snapshot.status).toBe('ready');
  } finally {
    userWrite.resolve();
    titleWrite.resolve();
    await run;
  }
});

test('Stop releases the Context reservation even while saving the user message', async () => {
  const session = getChatSession('stop-during-write');
  const request = { controller: new AbortController(), saving: true };
  const tokenize = mock(async () => 1);
  session.request = request;
  const count = countContextTokens({
    tokenizer: tokenize,
    text: 'Stopped',
    signal: new AbortController().signal,
  });
  try {
    await Bun.sleep(10);
    expect(tokenize).not.toHaveBeenCalled();
    request.controller.abort();
    expect(await count).toBe(1);
    expect(session.request).toBe(request);
  } finally {
    session.finish(request);
  }
}, 3000);
