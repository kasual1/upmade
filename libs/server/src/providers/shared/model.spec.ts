import { isUpmadeChatError, MODEL_BUSY, UpmadeChatError } from '../../errors';
import type { UpmadeChatStreamEvent } from '../../protocol';
import type { UpmadeChatModelOptions, UpmadeChatRetry, UpmadeChatUsage } from '../../types';
import { createProviderModel, type ProviderSpec } from './model';
import { HEADERS_TIMEOUT_MS, ProviderError } from './post';
import { parseEvent, readServerSentEvents } from './sse';
import { chatRequest, errorOf, jsonResponse, mockFetch, neverAnswers, sseResponse, streamModel } from './test-utils';

/**
 * A provider whose stream holds Upmade events as they are. `{ busy: true }` is an in-stream overload error and
 * `{ usage: … }` reports tokens.
 */
const spec: ProviderSpec = {
  provider: 'test',
  displayName: 'Test',
  envKeys: ['TEST_API_KEY', 'TEST_OTHER_API_KEY'],
  request: ({ model, request, apiKey }) => ({
    url: `https://example.test/${model}`,
    headers: { authorization: `Bearer ${apiKey}` },
    body: { model, messages: request.messages.length },
  }),
  async *read(response, context) {
    for await (const data of readServerSentEvents(response, 'Test')) {
      const event = parseEvent<Record<string, unknown>>(data, 'Test');
      if (event['busy']) {
        throw new ProviderError(MODEL_BUSY, 503, { busy: 'busy', detail: `${context.model} is overloaded.` });
      }
      if (event['broken']) {
        throw new ProviderError('The answer broke off.', 502, { detail: 'broken' });
      }
      if (event['usage']) {
        context.onUsage(event['usage'] as { inputTokens: number; outputTokens: number });
        context.onUsage({ inputTokens: 999, outputTokens: 999 });
        continue;
      }
      yield event as unknown as UpmadeChatStreamEvent;
    }
  },
};

const finish = { type: 'finish', stopReason: 'end' };
const answer = (text = 'Hi') => sseResponse([{ type: 'text-delta', text }, finish]);
const busyAnswer = (status: number, headers: Record<string, string> = {}) =>
  jsonResponse(status, { error: { message: 'Overloaded' } }, { 'retry-after': '0.001', ...headers });

const model = (options: UpmadeChatModelOptions = {}) =>
  createProviderModel(spec, 'model-a', { apiKey: 'key', fallbackModels: ['model-b'], ...options });

describe('createProviderModel', () => {
  const env = { ...process.env };

  beforeEach(() => {
    delete process.env.TEST_API_KEY;
    delete process.env.TEST_OTHER_API_KEY;
  });

  afterEach(() => {
    process.env = { ...env };
    jest.useRealTimers();
  });

  it('streams the events of the first model', async () => {
    const fetch = mockFetch(answer());
    const created = model({ fetch });
    expect(created.provider).toBe('test');
    expect(created.model).toBe('model-a');
    expect(await streamModel(created, chatRequest())).toEqual([{ type: 'text-delta', text: 'Hi' }, finish]);
    expect(fetch.calls[0].url).toBe('https://example.test/model-a');
    expect(fetch.calls[0].body).toEqual({ model: 'model-a', messages: 1 });
  });

  it('answers 503 naming the environment variable when there is no key', async () => {
    const fetch = mockFetch();
    const error = await errorOf(streamModel(createProviderModel(spec, 'model-a', { fetch }), chatRequest()));
    expect(isUpmadeChatError(error)).toBe(true);
    expect(error).toMatchObject({
      status: 503,
      message: 'The chat is not set up on this server (TEST_API_KEY is missing).',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads the key from the environment at request time, in the order of envKeys', async () => {
    const fetch = mockFetch(answer(), answer());
    const created = createProviderModel(spec, 'model-a', { fetch });
    process.env.TEST_OTHER_API_KEY = 'other-key';
    await streamModel(created, chatRequest());
    process.env.TEST_API_KEY = 'env-key';
    await streamModel(created, chatRequest());
    expect(fetch.calls.map(call => call.headers['authorization'])).toEqual(['Bearer other-key', 'Bearer env-key']);
  });

  it('uses the apiKey option over the environment', async () => {
    process.env.TEST_API_KEY = 'env-key';
    const fetch = mockFetch(answer());
    await streamModel(model({ fetch, apiKey: 'option-key' }), chatRequest());
    expect(fetch.calls[0].headers['authorization']).toBe('Bearer option-key');
  });

  it('adds the headers option over the provider headers', async () => {
    const fetch = mockFetch(answer());
    await streamModel(model({ fetch, headers: { 'x-beta': 'on', 'authorization': 'Bearer custom' } }), chatRequest());
    expect(fetch.calls[0].headers).toEqual({
      'content-type': 'application/json',
      'authorization': 'Bearer custom',
      'x-beta': 'on',
    });
  });

  it('looks the global fetch up at request time', async () => {
    const created = model();
    const fetch = mockFetch(answer());
    const spy = jest.spyOn(globalThis, 'fetch').mockImplementation(fetch);
    try {
      expect(await streamModel(created, chatRequest())).toHaveLength(2);
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it.each([429, 503, 529])('moves on to the next model when one is busy (%i)', async status => {
    const fetch = mockFetch(busyAnswer(status), busyAnswer(status), answer('From B'));
    const onRetry = jest.fn<void, [UpmadeChatRetry]>();
    const events = await streamModel(model({ fetch }), chatRequest(), { onRetry });
    expect(events[0]).toEqual({ type: 'text-delta', text: 'From B' });
    expect(fetch.calls.map(call => call.url)).toEqual([
      'https://example.test/model-a',
      'https://example.test/model-a',
      'https://example.test/model-b',
    ]);
    // The body is built for each model.
    expect(fetch.calls[2].body).toEqual({ model: 'model-b', messages: 1 });
    expect(onRetry).toHaveBeenLastCalledWith({
      provider: 'test',
      model: 'model-a',
      reason: 'busy',
      status,
      message: `Test (model-a) answered ${status}: Overloaded`,
      nextModel: 'model-b',
    });
  });

  it('moves on to the next model when one does not start answering in time', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    const fetch = mockFetch(neverAnswers, answer('From B'));
    const onRetry = jest.fn<void, [UpmadeChatRetry]>();
    const events = streamModel(model({ fetch }), chatRequest(), { onRetry });
    await jest.advanceTimersByTimeAsync(HEADERS_TIMEOUT_MS);
    expect(await events).toEqual([{ type: 'text-delta', text: 'From B' }, finish]);
    expect(onRetry).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'model-a', reason: 'timeout', nextModel: 'model-b' }),
    );
  });

  it('throws the last busy error when every model is busy', async () => {
    const fetch = mockFetch(busyAnswer(429), busyAnswer(429), busyAnswer(503), busyAnswer(503));
    const onRetry = jest.fn<void, [UpmadeChatRetry]>();
    const error = await errorOf(streamModel(model({ fetch }), chatRequest(), { onRetry }));
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({
      status: 503,
      message: MODEL_BUSY,
      detail: 'Test (model-b) answered 503: Overloaded',
    });
    expect(fetch).toHaveBeenCalledTimes(4);
    // Two retries and one move to model-b.
    expect(onRetry.mock.calls.map(([retry]) => retry.nextModel)).toEqual([undefined, 'model-b', undefined]);
  });

  it('does not move on for other errors, e.g. a bad request', async () => {
    const fetch = mockFetch(jsonResponse(400, { error: { message: 'Bad request' } }), answer());
    const onRetry = jest.fn();
    const error = await errorOf(streamModel(model({ fetch }), chatRequest(), { onRetry }));
    expect(error).toMatchObject({ status: 502, providerStatus: 400 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('moves on when the stream reports an overload before the first event', async () => {
    const fetch = mockFetch(sseResponse([{ busy: true }]), answer('From B'));
    const onRetry = jest.fn<void, [UpmadeChatRetry]>();
    const events = await streamModel(model({ fetch }), chatRequest(), { onRetry });
    expect(events[0]).toEqual({ type: 'text-delta', text: 'From B' });
    expect(onRetry).toHaveBeenCalledWith({
      provider: 'test',
      model: 'model-a',
      reason: 'busy',
      status: undefined,
      message: 'model-a is overloaded.',
      nextModel: 'model-b',
    });
  });

  it('throws an overload after the first event: what was streamed cannot be taken back', async () => {
    const fetch = mockFetch(sseResponse([{ type: 'text-delta', text: 'Hal' }, { busy: true }]), answer());
    const events: UpmadeChatStreamEvent[] = [];
    const error = await errorOf(
      (async () => {
        for await (const event of model({ fetch }).stream(chatRequest(), { signal: new AbortController().signal })) {
          events.push(event);
        }
      })(),
    );
    expect(events).toEqual([{ type: 'text-delta', text: 'Hal' }]);
    expect(error).toMatchObject({ busy: 'busy', detail: 'model-a is overloaded.' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('throws other stream errors as they are', async () => {
    const fetch = mockFetch(sseResponse([{ broken: true }]), answer());
    const error = await errorOf(streamModel(model({ fetch }), chatRequest()));
    expect(error).toMatchObject({ status: 502, detail: 'broken' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports usage once, with the provider and the model that answered', async () => {
    const usage = { inputTokens: 10, outputTokens: 5, cachedInputTokens: 2 };
    const fetch = mockFetch(busyAnswer(503), busyAnswer(503), sseResponse([{ usage }, finish]));
    const onUsage = jest.fn<void, [UpmadeChatUsage]>();
    await streamModel(model({ fetch }), chatRequest(), { onUsage });
    expect(onUsage.mock.calls).toEqual([[{ provider: 'test', model: 'model-b', ...usage }]]);
  });

  it('rethrows an abort as it is, without trying the next model', async () => {
    const controller = new AbortController();
    const reason = new Error('client went away');
    const fetch = mockFetch(call => {
      controller.abort(reason);
      return Promise.reject(call.signal?.reason);
    });
    const onRetry = jest.fn();
    const error = await errorOf(streamModel(model({ fetch }), chatRequest(), { signal: controller.signal, onRetry }));
    expect(error).toBe(reason);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('needs a model name', () => {
    expect(() => createProviderModel(spec, '', {})).toThrow(TypeError);
    expect(() => createProviderModel(spec, '  ', {})).toThrow("test() needs a model name, e.g. test('…').");
    expect(() => createProviderModel(spec, undefined as unknown as string)).toThrow(TypeError);
  });

  it('drops duplicate and empty fallback models', async () => {
    const fetch = mockFetch(...Array.from({ length: 4 }, () => busyAnswer(503)));
    const created = createProviderModel(spec, 'model-a', {
      apiKey: 'key',
      fallbackModels: ['model-a', ' model-b ', '', 'model-b'],
      fetch,
    });
    const error = await errorOf(streamModel(created, chatRequest()));
    expect(error).toBeInstanceOf(UpmadeChatError);
    expect(fetch.calls.map(call => call.url)).toEqual([
      'https://example.test/model-a',
      'https://example.test/model-a',
      'https://example.test/model-b',
      'https://example.test/model-b',
    ]);
  });
});
