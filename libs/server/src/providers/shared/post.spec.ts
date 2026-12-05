import { isUpmadeChatError, MODEL_BUSY, MODEL_UNAVAILABLE } from '../../errors';
import type { UpmadeChatRetry } from '../../types';
import { HEADERS_TIMEOUT_MS, mergeHeaders, post, ProviderError, wait, type PostOptions } from './post';
import { deeplyNested, errorOf, jsonResponse, mockFetch, neverAnswers, type FetchMock } from './test-utils';

const ok = () => new Response('data: {}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });

const geminiError = (status: number, message: string, details?: unknown[]) =>
  jsonResponse(status, [{ error: { code: status, message, ...(details ? { details } : {}) } }]);

describe('post', () => {
  let onRetry: jest.Mock<void, [UpmadeChatRetry]>;
  let controller: AbortController;

  beforeEach(() => {
    // Real microtasks and immediates: Response bodies are read with them.
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    onRetry = jest.fn();
    controller = new AbortController();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function send(fetch: FetchMock, options: Partial<PostOptions> = {}): Promise<Response> {
    return post({
      provider: 'gemini',
      displayName: 'Gemini',
      model: 'model-a',
      url: 'https://example.test/v1/models/model-a:streamGenerateContent?alt=sse',
      headers: { 'x-goog-api-key': 'key' },
      body: { contents: [] },
      signal: controller.signal,
      fetch,
      onRetry,
      ...options,
    });
  }

  /** The outcome of a promise, without an unhandled rejection while the fake clock runs. */
  function outcome<T>(promise: Promise<T>): Promise<{ value?: T; error?: unknown }> {
    return promise.then(
      value => ({ value }),
      (error: unknown) => ({ error }),
    );
  }

  /** Runs `post` to its end, letting the fake clock run through every wait. */
  async function settle<T>(promise: Promise<T>): Promise<{ value?: T; error?: unknown }> {
    const result = outcome(promise);
    await jest.runAllTimersAsync();
    return result;
  }

  it('posts JSON with the headers as a plain object', async () => {
    const response = ok();
    const fetch = mockFetch(response);
    expect(await send(fetch)).toBe(response);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [call] = fetch.calls;
    expect(call.url).toBe('https://example.test/v1/models/model-a:streamGenerateContent?alt=sse');
    expect(call.init.method).toBe('POST');
    expect(call.init.headers).toEqual({ 'content-type': 'application/json', 'x-goog-api-key': 'key' });
    expect(call.body).toEqual({ contents: [] });
    expect(call.signal).toBeInstanceOf(AbortSignal);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('sends one value per header when the headers name content-type in another case', async () => {
    const fetch = mockFetch(ok());
    await send(fetch, { headers: { 'X-Goog-Api-Key': 'key', 'Content-Type': 'application/json; charset=utf-8' } });
    const [call] = fetch.calls;
    expect(call.init.headers).toEqual({
      'content-type': 'application/json; charset=utf-8',
      'x-goog-api-key': 'key',
    });
    // What fetch sends: two spellings of one header would be joined into one value.
    expect(new Headers(call.init.headers).get('content-type')).toBe('application/json; charset=utf-8');
  });

  it.each([
    ['a BigInt', { seed: BigInt(1) }, TypeError],
    ['nesting too deep for JSON.stringify', { contents: [deeplyNested(100_000)] }, RangeError],
  ])('fails as the server without calling the provider when the body has %s', async (_name, body, cause) => {
    const fetch = mockFetch(ok());
    const { error } = await settle(send(fetch, { body }));
    // The server's own data (requests are checked for depth when they arrive): not the client's fault, no 4xx, and
    // not a ProviderError, which a fallback model could help with.
    expect(isUpmadeChatError(error)).toBe(false);
    expect((error as Error).message).toMatch(/^Could not write the request for Gemini: /);
    expect((error as Error).cause).toBeInstanceOf(cause);
    expect(fetch).not.toHaveBeenCalled();
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('calls fetch without a `this`, as browsers and Workers need', async () => {
    let self: unknown = 'not called';
    const fetch = mockFetch(ok());
    const unbound = function (this: unknown, ...args: Parameters<typeof globalThis.fetch>) {
      self = this;
      return fetch(...args);
    };
    await send(unbound as unknown as FetchMock);
    expect(self).toBeUndefined();
  });

  it('makes no more calls than attempts', async () => {
    const fetch = mockFetch(jsonResponse(503, { error: { message: 'Overloaded' } }), ok());
    const { error } = await settle(send(fetch, { attempts: 1 }));
    expect(error).toMatchObject({ busy: 'busy', status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('serializes the body once for both tries', async () => {
    const toJSON = jest.fn(() => ({ contents: [] }));
    const fetch = mockFetch(new TypeError('fetch failed'), ok());
    await settle(send(fetch, { body: { toJSON } }));
    expect(fetch.calls.map(call => call.body)).toEqual([{ contents: [] }, { contents: [] }]);
    expect(toJSON).toHaveBeenCalledTimes(1);
  });

  it('tries once more after a network error', async () => {
    const response = ok();
    const fetch = mockFetch(new TypeError('fetch failed'), response);
    const promise = send(fetch);
    await jest.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(await promise).toBe(response);
    expect(onRetry).toHaveBeenCalledWith({
      provider: 'gemini',
      model: 'model-a',
      reason: 'network',
      message: 'fetch failed',
      retryInMs: 1000,
    });
  });

  it('answers 502 when the provider can not be reached twice', async () => {
    const cause = new TypeError('fetch failed');
    const fetch = mockFetch(new TypeError('fetch failed'), cause);
    const { error } = await settle(send(fetch));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ status: 502, message: MODEL_UNAVAILABLE, detail: 'Could not reach Gemini.', cause });
    expect((error as ProviderError).busy).toBeUndefined();
  });

  it('tries a server error once more after 1.5 s, then answers 502 with the details for the logs', async () => {
    const fetch = mockFetch(geminiError(500, 'Internal error'), geminiError(500, 'Internal error again'));
    const promise = outcome(send(fetch));
    await jest.advanceTimersByTimeAsync(1499);
    expect(fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    const { error } = await promise;
    expect(onRetry).toHaveBeenCalledWith({
      provider: 'gemini',
      model: 'model-a',
      reason: 'server-error',
      status: 500,
      message: 'Internal error',
      retryInMs: 1500,
    });
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({
      status: 502,
      providerStatus: 500,
      message: MODEL_UNAVAILABLE,
      detail: 'Gemini (model-a) answered 500: Internal error again',
    });
    // Users only see the generic message: the provider's can hold account or quota details.
    expect((error as Error).message).not.toContain('Internal');
    expect((error as ProviderError).busy).toBeUndefined();
  });

  it('waits as long as Retry-After says', async () => {
    const response = ok();
    const fetch = mockFetch(jsonResponse(503, { error: { message: 'Overloaded' } }, { 'retry-after': '3' }), response);
    const promise = send(fetch);
    await jest.advanceTimersByTimeAsync(2999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(await promise).toBe(response);
    expect(onRetry).toHaveBeenCalledWith(expect.objectContaining({ reason: 'busy', status: 503, retryInMs: 3000 }));
  });

  it('waits at most 10 s, whatever Retry-After says', async () => {
    const response = ok();
    const fetch = mockFetch(jsonResponse(429, { error: { message: 'Slow down' } }, { 'retry-after': '120' }), response);
    const promise = send(fetch);
    await jest.advanceTimersByTimeAsync(9999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(await promise).toBe(response);
    expect(onRetry).toHaveBeenCalledWith(expect.objectContaining({ reason: 'busy', status: 429, retryInMs: 10_000 }));
  });

  it('does not try again when the provider says so (x-should-retry: false)', async () => {
    const fetch = mockFetch(jsonResponse(500, { error: { message: 'Boom' } }, { 'x-should-retry': 'false' }));
    const { error } = await settle(send(fetch));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
    expect(error).toMatchObject({ status: 502, providerStatus: 500 });
  });

  it.each([
    [429, 429],
    [503, 503],
    [529, 503],
  ])('reports a model that is still busy after the retry (%i) as busy, with status %i', async (status, answered) => {
    const busy = () =>
      jsonResponse(
        status,
        { type: 'error', error: { type: 'overloaded_error', message: 'Busy' } },
        { 'retry-after': '2' },
      );
    const fetch = mockFetch(busy(), busy());
    const { error } = await settle(send(fetch, { provider: 'anthropic', displayName: 'Anthropic' }));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({
      status: answered,
      message: MODEL_BUSY,
      busy: 'busy',
      providerStatus: status,
      retryAfter: 2,
      detail: `Anthropic (model-a) answered ${status}: Busy`,
    });
  });

  it('leaves retryAfter out when the provider names no wait', async () => {
    const fetch = mockFetch(jsonResponse(503, {}), jsonResponse(503, {}));
    const { error } = await settle(send(fetch));
    expect(error).toMatchObject({ status: 503, busy: 'busy' });
    expect((error as ProviderError).retryAfter).toBeUndefined();
  });

  it("reads Gemini's error, which is wrapped in an array", async () => {
    const fetch = mockFetch(geminiError(400, 'API key not valid. Please pass a valid API key.'));
    const { error } = await settle(send(fetch));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(error).toMatchObject({
      status: 502,
      providerStatus: 400,
      message: MODEL_UNAVAILABLE,
      detail: 'Gemini (model-a) answered 400: API key not valid. Please pass a valid API key.',
    });
  });

  it('falls back to the status text when the error is not JSON', async () => {
    const fetch = mockFetch(new Response('<html>Bad gateway</html>', { status: 401, statusText: 'Unauthorized' }));
    const { error } = await settle(send(fetch));
    expect(error).toMatchObject({ detail: 'Gemini (model-a) answered 401: Unauthorized' });
  });

  it("waits for Google's RetryInfo.retryDelay", async () => {
    const response = ok();
    const retryInfo = { '@type': 'type.googleapis.com/google.rpc.RetryInfo', 'retryDelay': '7s' };
    const fetch = mockFetch(geminiError(429, 'Quota exceeded', [retryInfo]), response);
    const promise = send(fetch);
    await jest.advanceTimersByTimeAsync(6999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(await promise).toBe(response);
    expect(onRetry).toHaveBeenCalledWith(expect.objectContaining({ reason: 'busy', status: 429, retryInMs: 7000 }));
  });

  it('does not try again when a daily quota is used up, so the next model gets its turn at once', async () => {
    const details = [
      {
        '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
        'violations': [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '250' }],
      },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', 'retryDelay': '41s' },
    ];
    const fetch = mockFetch(geminiError(429, 'You exceeded your current quota.', details));
    const { error } = await settle(send(fetch));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
    expect(error).toMatchObject({ status: 429, busy: 'busy', providerStatus: 429, retryAfter: 41 });
  });

  it('gives up on a model that does not start answering within 20 s', async () => {
    const fetch = mockFetch(neverAnswers);
    const promise = outcome(send(fetch));
    await jest.advanceTimersByTimeAsync(HEADERS_TIMEOUT_MS - 1);
    expect(fetch.calls[0].signal?.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    const { error } = await promise;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({
      status: 503,
      message: MODEL_BUSY,
      busy: 'timeout',
      detail: 'Gemini (model-a) did not start answering within 20 s.',
    });
  });

  it('only times the start of the answer, not its streaming', async () => {
    const response = ok();
    const fetch = mockFetch(response);
    await send(fetch);
    await jest.advanceTimersByTimeAsync(HEADERS_TIMEOUT_MS * 2);
    expect(fetch.calls[0].signal?.aborted).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("rethrows the caller's abort as it is", async () => {
    const reason = new Error('client went away');
    const fetch = mockFetch(neverAnswers);
    const promise = outcome(send(fetch));
    await jest.advanceTimersByTimeAsync(100);
    controller.abort(reason);
    const { error } = await promise;
    expect(error).toBe(reason);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('stops waiting for a retry when the caller aborts', async () => {
    const reason = new Error('stopped');
    const fetch = mockFetch(jsonResponse(503, {}));
    const promise = outcome(send(fetch));
    await jest.advanceTimersByTimeAsync(100);
    expect(onRetry).toHaveBeenCalledTimes(1);
    controller.abort(reason);
    const { error } = await promise;
    expect(error).toBe(reason);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('mergeHeaders', () => {
  it('joins header objects with lower-case names, later ones winning', () => {
    expect(
      mergeHeaders(
        { 'x-api-key': 'adapter', 'anthropic-version': '2026-10-21' },
        undefined,
        { 'X-Api-Key': 'user', 'Anthropic-Beta': 'beta' },
        { 'anthropic-beta': 'last' },
      ),
    ).toEqual({ 'x-api-key': 'user', 'anthropic-version': '2026-10-21', 'anthropic-beta': 'last' });
  });
});

describe('wait', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('resolves after the time', async () => {
    const done = jest.fn();
    void wait(500, new AbortController().signal).then(done);
    await jest.advanceTimersByTimeAsync(499);
    expect(done).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });

  it('rejects with the reason of an aborted signal, also one aborted before', async () => {
    const reason = new Error('stop');
    await expect(wait(500, AbortSignal.abort(reason))).rejects.toBe(reason);
    const controller = new AbortController();
    const promise = errorOf(wait(500, controller.signal));
    controller.abort(reason);
    expect(await promise).toBe(reason);
    expect(jest.getTimerCount()).toBe(0);
  });
});
