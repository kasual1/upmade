import { MODEL_BUSY, MODEL_FAILED, UpmadeChatError } from './errors';
import { createChatHandler } from './handler';
import type { UpmadeChatRequest, UpmadeChatStreamEvent } from './protocol';
import { aborted, chatRequest, deferred, fakeModel, postRequest, readNdjson } from './test-utils';
import type { UpmadeChatRetry, UpmadeChatUsage } from './types';

const finish: UpmadeChatStreamEvent = { type: 'finish', stopReason: 'end' };
const hi: UpmadeChatStreamEvent = { type: 'text-delta', text: 'Hi' };

/** A model that answers "Hi". */
function hiModel() {
  return fakeModel(async function* () {
    yield hi;
    yield finish;
  });
}

async function errorBody(response: Response): Promise<{ message: string; retryAfter?: number }> {
  return ((await response.json()) as { error: { message: string; retryAfter?: number } }).error;
}

const decode = (chunk: ReadableStreamReadResult<Uint8Array>) => new TextDecoder().decode(chunk.value);

/** Lets pending promise callbacks run. */
const flush = () => new Promise(resolve => setImmediate(resolve));

const json = { 'content-type': 'application/json' };

/** A request body that counts how often it was read, and whether it was cancelled. Reads nothing ahead. */
function countingBody(chunk: string) {
  const state = { reads: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        state.reads++;
        controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
      cancel() {
        state.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return Object.assign(state, { body });
}

describe('createChatHandler', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('needs a model', () => {
    expect(() => createChatHandler({} as never)).toThrow(TypeError);
  });

  describe('requests', () => {
    it('answers 405 to anything but POST', async () => {
      const model = hiModel();
      const response = await createChatHandler({ model })(new Request('http://localhost/api/chat'));
      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('POST');
      expect((await errorBody(response)).message).toEqual(expect.any(String));
      expect(model.calls).toHaveLength(0);
    });

    it('answers 413 when the Content-Length is over the limit, without reading the body', async () => {
      const model = hiModel();
      const handler = createChatHandler({ model, limits: { maxBodyBytes: 1000 } });
      // A small, valid body: only the declared length is over the limit.
      const upload = countingBody(JSON.stringify(chatRequest()));
      const request = new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { ...json, 'content-length': '1000000' },
        body: upload.body,
        duplex: 'half',
      } as RequestInit);
      const response = await handler(request);
      expect(response.status).toBe(413);
      expect(await errorBody(response)).toEqual({ message: 'The request is too large.' });
      await flush();
      expect(upload.reads).toBe(0);
      expect(upload.cancelled).toBe(true);
      expect(model.calls).toHaveLength(0);
    });

    it('answers 413 when a body without a Content-Length grows over the limit', async () => {
      const model = hiModel();
      const handler = createChatHandler({ model, limits: { maxBodyBytes: 10 } });
      let pulled = 0;
      let cancelled = false;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          pulled++;
          controller.enqueue(new TextEncoder().encode('{"aaaaa":1}'.slice(0, 6)));
        },
        cancel() {
          cancelled = true;
        },
      });
      const request = new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: json,
        body,
        duplex: 'half',
      } as RequestInit);
      const response = await handler(request);
      expect(response.status).toBe(413);
      expect((await errorBody(response)).message).toBe('The request is too large.');
      expect(pulled).toBeLessThan(4);
      await flush();
      expect(cancelled).toBe(true);
      expect(model.calls).toHaveLength(0);
    });

    it.each([
      ['invalid JSON', '{"version":', 'The body must be a JSON chat request.'],
      ['an empty body', '', 'The body must be a JSON chat request.'],
      ['a JSON string', '"hi"', 'The body must be a JSON chat request.'],
      ['an invalid request', JSON.stringify({ version: 2 }), 'Unsupported chat protocol version (expected 1).'],
    ])('answers 400 to %s', async (_name, body, message) => {
      const model = hiModel();
      const onError = jest.fn();
      const response = await createChatHandler({ model, onError })(
        new Request('http://localhost/api/chat', { method: 'POST', headers: json, body }),
      );
      expect(response.status).toBe(400);
      expect(response.headers.get('Content-Type')).toContain('application/json');
      expect(await response.json()).toEqual({ error: { message } });
      expect(model.calls).toHaveLength(0);
      expect(onError).not.toHaveBeenCalled();
    });

    it('answers 400 to a request nested too deeply, before onRequest and the model', async () => {
      // Too deep for JSON.stringify, which the handler and the adapters use on tool outputs and inputs.
      const deep = '{"a":'.repeat(20_000) + '1' + '}'.repeat(20_000);
      const parts = [{ type: 'tool-result', toolCallId: 'c1', name: 'create_shape', output: 'DEEP' }];
      const body = JSON.stringify(chatRequest({ messages: [{ role: 'tool', parts }] } as Partial<UpmadeChatRequest>));
      const model = hiModel();
      const onRequest = jest.fn();
      const onError = jest.fn();
      const response = await createChatHandler({ model, onRequest, onError })(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: json,
          body: body.replace('"DEEP"', deep),
        }),
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: { message: 'The request is nested too deeply.' } });
      expect(onRequest).not.toHaveBeenCalled();
      expect(model.calls).toHaveLength(0);
      expect(onError).not.toHaveBeenCalled();
    });

    it('answers 400 to a POST without a body', async () => {
      const response = await createChatHandler({ model: hiModel() })(
        new Request('http://localhost/api/chat', { method: 'POST', headers: json }),
      );
      expect(response.status).toBe(400);
    });

    it('answers 415 to a body that is not sent as JSON, without reading it', async () => {
      // A cross-site form or fetch can send text/plain without a CORS preflight.
      const model = hiModel();
      const onError = jest.fn();
      const upload = countingBody(JSON.stringify(chatRequest()));
      const response = await createChatHandler({ model, onError })(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'text/plain;charset=UTF-8' },
          body: upload.body,
          duplex: 'half',
        } as RequestInit),
      );
      expect(response.status).toBe(415);
      expect(await errorBody(response)).toEqual({
        message: 'Send chat requests as JSON (Content-Type: application/json).',
      });
      await flush();
      expect(upload.reads).toBe(0);
      expect(upload.cancelled).toBe(true);
      expect(model.calls).toHaveLength(0);
      expect(onError).not.toHaveBeenCalled();
    });

    it('answers 415 to a body without a Content-Type', async () => {
      const model = hiModel();
      const request = new Request('http://localhost/api/chat', {
        method: 'POST',
        body: new TextEncoder().encode(JSON.stringify(chatRequest())),
      });
      expect(request.headers.get('content-type')).toBeNull();
      const response = await createChatHandler({ model })(request);
      expect(response.status).toBe(415);
      expect(model.calls).toHaveLength(0);
    });

    it.each(['application/json; charset=utf-8', 'application/vnd.api+json'])('takes a body sent as %s', async type => {
      const response = await createChatHandler({ model: hiModel() })(
        postRequest(chatRequest(), { headers: { 'content-type': type } }),
      );
      expect(response.status).toBe(200);
      expect((await readNdjson(response)).events).toEqual([hi, finish]);
    });

    it('gives the model tool results without output as text, also to onRequest', async () => {
      // The session sends no output when a tool returned undefined, and keeps the result in its history.
      const model = hiModel();
      const onRequest = jest.fn();
      const request = chatRequest({
        messages: [
          { role: 'user', parts: [{ type: 'text', text: 'Draw' }] },
          { role: 'assistant', parts: [{ type: 'tool-call', id: 'c1', name: 'draw', input: {} }] },
          {
            role: 'tool',
            parts: [
              { type: 'tool-result', toolCallId: 'c1', name: 'draw' } as never,
              { type: 'tool-result', toolCallId: 'c2', name: 'draw', output: { done: true } } as never,
              { type: 'tool-result', toolCallId: 'c3', name: 'draw', output: '"ok"' },
            ],
          },
        ],
      });
      const response = await createChatHandler({ model, onRequest })(postRequest(request));
      expect(response.status).toBe(200);
      await response.text();
      const outputs = (model.request?.messages[2].parts ?? []).map(part => (part as { output?: unknown }).output);
      expect(outputs).toEqual(['null', '{"done":true}', '"ok"']);
      expect(onRequest.mock.calls[0][0]).toEqual(model.request);
      // Messages without such results are passed on as they are.
      expect(model.request?.messages[0]).toEqual(request.messages[0]);
    });

    it('answers 500 and tells onError when the body was already read', async () => {
      const onError = jest.fn();
      const request = postRequest(chatRequest());
      await request.text();
      const response = await createChatHandler({ model: hiModel(), onError })(request);
      expect(response.status).toBe(500);
      expect(onError).toHaveBeenCalledWith(expect.any(TypeError), undefined);
    });
  });

  describe('onRequest', () => {
    it('refuses with the status, Retry-After and message of an UpmadeChatError, without onError', async () => {
      const model = hiModel();
      const onError = jest.fn();
      const handler = createChatHandler<{ userId: string }>({
        model,
        onError,
        onRequest: () => {
          throw new UpmadeChatError('You have used up the chat for now.', 429, { retryAfter: 30 });
        },
      });
      const response = await handler(postRequest(chatRequest()), { userId: 'u1' });
      expect(response.status).toBe(429);
      expect(response.headers.get('Retry-After')).toBe('30');
      expect(await errorBody(response)).toEqual({ message: 'You have used up the chat for now.', retryAfter: 30 });
      expect(model.calls).toHaveLength(0);
      expect(onError).not.toHaveBeenCalled();
    });

    it('recognizes an UpmadeChatError of another copy of the package by its brand', async () => {
      const foreign = Object.assign(new Error('Sign in to chat.'), { status: 401 });
      Object.defineProperty(foreign, Symbol.for('upmade.chatError'), { value: true });
      const onError = jest.fn();
      const response = await createChatHandler({
        model: hiModel(),
        onError,
        onRequest: async () => {
          throw foreign;
        },
      })(postRequest(chatRequest()));
      expect(response.status).toBe(401);
      expect(response.headers.get('Retry-After')).toBeNull();
      expect(await errorBody(response)).toEqual({ message: 'Sign in to chat.' });
      expect(onError).not.toHaveBeenCalled();
    });

    it('answers 500 to other errors and passes them to onError', async () => {
      const model = hiModel();
      const onError = jest.fn();
      const failure = new Error('database down');
      const handler = createChatHandler<{ userId: string }>({
        model,
        onError,
        onRequest: async () => {
          throw failure;
        },
      });
      const response = await handler(postRequest(chatRequest()), { userId: 'u1' });
      expect(response.status).toBe(500);
      expect(await errorBody(response)).toEqual({ message: 'The server could not handle the request.' });
      expect(onError).toHaveBeenCalledWith(failure, { userId: 'u1' });
      expect(model.calls).toHaveLength(0);
    });

    it('uses the request it returns', async () => {
      const model = hiModel();
      const onRequest = jest.fn((request: UpmadeChatRequest): UpmadeChatRequest => ({
        ...request,
        tools: [],
        instructions: 'Replaced.',
      }));
      const handler = createChatHandler<{ userId: string }>({ model, onRequest });
      await (await handler(postRequest(chatRequest()), { userId: 'u1' })).text();
      expect(onRequest).toHaveBeenCalledWith(chatRequest(), { userId: 'u1' });
      expect(model.request).toMatchObject({ tools: [], instructions: 'Replaced.' });
    });
  });

  describe('instructions', () => {
    it.each([
      ['joins the client’s first', 'Client.', 'Server.', 'Client.\n\nServer.'],
      ['uses the server’s alone', undefined, '  Server. ', 'Server.'],
      ['uses the client’s alone', 'Client.', undefined, 'Client.'],
      ['skips empty ones', '   ', 'Server.', 'Server.'],
      ['leaves them out when both are empty', '', ' ', undefined],
      ['leaves them out when there are none', undefined, undefined, undefined],
    ])('%s', async (_name, client, server, expected) => {
      const model = hiModel();
      const handler = createChatHandler({ model, instructions: server });
      await (await handler(postRequest(chatRequest({ instructions: client })))).text();
      expect(model.request?.instructions).toBe(expected);
      expect('instructions' in model.request!).toBe(expected !== undefined);
    });
  });

  describe('errors before the first event', () => {
    const busy = () => new UpmadeChatError(MODEL_BUSY, 503, { detail: 'Gemini: secret details', retryAfter: 2 });

    it('answers with the status and generic message of an UpmadeChatError, and tells onError', async () => {
      const failure = busy();
      const onError = jest.fn();
      const model = fakeModel(async function* () {
        throw failure;
      });
      const response = await createChatHandler({ model, onError })(postRequest(chatRequest()));
      expect(response.status).toBe(503);
      expect(response.headers.get('Retry-After')).toBe('2');
      expect(await errorBody(response)).toEqual({ message: MODEL_BUSY, retryAfter: 2 });
      expect(onError).toHaveBeenCalledWith(failure, undefined);
    });

    it('shows the provider’s details with exposeProviderErrors', async () => {
      const model = fakeModel(async function* () {
        throw busy();
      });
      const response = await createChatHandler({ model, exposeProviderErrors: true })(postRequest(chatRequest()));
      expect(response.status).toBe(503);
      expect((await errorBody(response)).message).toBe('Gemini: secret details');
    });

    it('answers 502 to other errors and passes them to onError with the context', async () => {
      const failure = new Error('socket hang up');
      const onError = jest.fn();
      const model = fakeModel(async function* () {
        throw failure;
      });
      const handler = createChatHandler<{ userId: string }>({ model, onError, exposeProviderErrors: true });
      const response = await handler(postRequest(chatRequest()), { userId: 'u1' });
      expect(response.status).toBe(502);
      expect(await errorBody(response)).toEqual({ message: 'The model failed to answer.' });
      expect(onError).toHaveBeenCalledWith(failure, { userId: 'u1' });
    });

    it('answers 502 when stream() throws right away', async () => {
      const onError = jest.fn();
      const model = {
        provider: 'fake',
        model: 'fake-model',
        stream(): AsyncIterable<UpmadeChatStreamEvent> {
          throw new Error('no key');
        },
      };
      const response = await createChatHandler({ model, onError })(postRequest(chatRequest()));
      expect(response.status).toBe(502);
      expect(onError).toHaveBeenCalledWith(new Error('no key'), undefined);
    });

    it('answers 502 when the model ends without any event', async () => {
      const onError = jest.fn();
      const model = fakeModel(async function* () {
        // No events at all.
      });
      const response = await createChatHandler({ model, onError })(postRequest(chatRequest()));
      expect(response.status).toBe(502);
      expect(await errorBody(response)).toEqual({ message: MODEL_FAILED });
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  describe('streaming', () => {
    it('streams the events as NDJSON', async () => {
      const response = await createChatHandler({ model: hiModel() })(postRequest(chatRequest()));
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('application/x-ndjson; charset=utf-8');
      expect(response.headers.get('Cache-Control')).toBe('no-cache, no-transform');
      expect(response.headers.get('X-Accel-Buffering')).toBe('no');
      const { text } = await readNdjson(response);
      expect(text).toBe(`${JSON.stringify(hi)}\n${JSON.stringify(finish)}\n`);
    });

    it('asks the model for events only as fast as the client reads them', async () => {
      let yielded = 0;
      const model = fakeModel(async function* () {
        for (let i = 0; i < 100; i++) {
          yielded++;
          yield { type: 'text-delta', text: String(i) };
        }
        yield finish;
      });
      const response = await createChatHandler({ model })(postRequest(chatRequest()));
      const reader = response.body!.getReader();
      await reader.read();
      await flush();
      expect(yielded).toBeLessThanOrEqual(3);
      await reader.read();
      await flush();
      expect(yielded).toBeLessThanOrEqual(4);
      await reader.cancel();
    });

    it('closes the answer when the model ends without finish', async () => {
      const model = fakeModel(async function* () {
        yield hi;
      });
      const { events } = await readNdjson(await createChatHandler({ model })(postRequest(chatRequest())));
      expect(events).toEqual([hi]);
    });

    it('turns an error after the first event into an error line and tells onError', async () => {
      const failure = new Error('connection reset');
      const onError = jest.fn();
      const model = fakeModel(async function* () {
        yield hi;
        throw failure;
      });
      const response = await createChatHandler({ model, onError })(postRequest(chatRequest()));
      expect(response.status).toBe(200);
      const { events } = await readNdjson(response);
      expect(events).toEqual([hi, { type: 'error', message: MODEL_FAILED }]);
      expect(onError).toHaveBeenCalledWith(failure, undefined);
    });

    it('uses the message rules of UpmadeChatErrors in the error line', async () => {
      const model = fakeModel(async function* () {
        yield hi;
        throw new UpmadeChatError('The answer broke off. Try again.', 502, { detail: 'Anthropic: overloaded' });
      });
      const generic = await readNdjson(await createChatHandler({ model })(postRequest(chatRequest())));
      expect(generic.events[1]).toEqual({ type: 'error', message: 'The answer broke off. Try again.' });
      const exposed = await readNdjson(
        await createChatHandler({ model, exposeProviderErrors: true })(postRequest(chatRequest())),
      );
      expect(exposed.events[1]).toEqual({ type: 'error', message: 'Anthropic: overloaded' });
    });

    it('stops reading after finish and lets the model clean up', async () => {
      const cleaned = deferred();
      let readOn = false;
      const model = fakeModel(async function* () {
        try {
          yield hi;
          yield finish;
          readOn = true;
          yield { type: 'text-delta', text: 'never' };
        } finally {
          cleaned.resolve();
        }
      });
      const { events } = await readNdjson(await createChatHandler({ model })(postRequest(chatRequest())));
      expect(events).toEqual([hi, finish]);
      await cleaned.promise;
      expect(readOn).toBe(false);
    });

    it('turns an event that is not JSON into an error line', async () => {
      const onError = jest.fn();
      const model = fakeModel(async function* () {
        yield hi;
        yield { type: 'text-delta', text: 10n } as unknown as UpmadeChatStreamEvent;
      });
      const { events } = await readNdjson(await createChatHandler({ model, onError })(postRequest(chatRequest())));
      expect(events).toEqual([hi, { type: 'error', message: MODEL_FAILED }]);
      expect(onError).toHaveBeenCalledWith(expect.any(TypeError), undefined);
    });
  });

  describe('aborts', () => {
    it('answers 499 and aborts the model when the client leaves before the first event', async () => {
      const client = new AbortController();
      const started = deferred();
      const onError = jest.fn();
      const model = fakeModel(async function* (_request, { signal }) {
        started.resolve();
        await aborted(signal);
        throw signal.reason;
      });
      const answer = createChatHandler({ model, onError })(postRequest(chatRequest(), { signal: client.signal }));
      await started.promise;
      client.abort();
      const response = await answer;
      expect(response.status).toBe(499);
      expect(model.options?.signal.aborted).toBe(true);
      expect(onError).not.toHaveBeenCalled();
    });

    it('answers 499 even when the model ignores the signal', async () => {
      const client = new AbortController();
      const started = deferred();
      const model = fakeModel(async function* () {
        started.resolve();
        await new Promise(() => undefined);
      });
      const answer = createChatHandler({ model })(postRequest(chatRequest(), { signal: client.signal }));
      await started.promise;
      client.abort();
      expect((await answer).status).toBe(499);
    });

    it('aborts the model when the client cancels the answer', async () => {
      const onError = jest.fn();
      const model = fakeModel(async function* (_request, { signal }) {
        yield hi;
        await aborted(signal);
        throw signal.reason;
      });
      const response = await createChatHandler({ model, onError })(postRequest(chatRequest()));
      const reader = response.body!.getReader();
      expect(JSON.parse(decode(await reader.read()))).toEqual(hi);
      await reader.cancel();
      expect(model.options?.signal.aborted).toBe(true);
      await flush();
      expect(onError).not.toHaveBeenCalled();
    });
  });

  describe('timing', () => {
    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    });

    it('answers 200 at commitAfterMs, sends heartbeats, and puts a later model error into the stream', async () => {
      const gate = deferred();
      const failure = new UpmadeChatError(MODEL_BUSY, 503, { detail: 'every model is busy' });
      const onError = jest.fn();
      const model = fakeModel(async function* () {
        await gate.promise;
        throw failure;
      });
      const handler = createChatHandler({ model, onError, stream: { commitAfterMs: 1000, heartbeatMs: 500 } });
      let response: Response | undefined;
      void handler(postRequest(chatRequest())).then(result => (response = result));

      await jest.advanceTimersByTimeAsync(999);
      expect(response).toBeUndefined();
      await jest.advanceTimersByTimeAsync(1);
      expect(response?.status).toBe(200);
      expect(response?.headers.get('Content-Type')).toContain('application/x-ndjson');

      const reader = response!.body!.getReader();
      // Right away, so that the status and headers go out.
      expect(decode(await reader.read())).toBe('\n');
      for (let i = 0; i < 2; i++) {
        const read = reader.read();
        await jest.advanceTimersByTimeAsync(499);
        let got = false;
        void read.then(() => (got = true));
        await flush();
        expect(got).toBe(false);
        await jest.advanceTimersByTimeAsync(1);
        expect(decode(await read)).toBe('\n');
      }

      gate.resolve();
      const line = await reader.read();
      expect(JSON.parse(decode(line))).toEqual({ type: 'error', message: MODEL_BUSY });
      expect((await reader.read()).done).toBe(true);
      expect(onError).toHaveBeenCalledWith(failure, undefined);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('keeps waiting for the same event across heartbeats', async () => {
      const gate = deferred();
      let nexts = 0;
      const model = {
        provider: 'fake',
        model: 'fake-model',
        stream: (): AsyncIterable<UpmadeChatStreamEvent> => ({
          [Symbol.asyncIterator]: () => ({
            next: async (): Promise<IteratorResult<UpmadeChatStreamEvent>> => {
              nexts++;
              if (nexts === 1) {
                return { value: hi, done: false };
              }
              await gate.promise;
              return { value: finish, done: false };
            },
          }),
        }),
      };
      const response = await createChatHandler({ model, stream: { heartbeatMs: 100 } })(postRequest(chatRequest()));
      const reader = response.body!.getReader();
      expect(JSON.parse(decode(await reader.read()))).toEqual(hi);
      for (let i = 0; i < 3; i++) {
        const read = reader.read();
        await jest.advanceTimersByTimeAsync(100);
        expect(decode(await read)).toBe('\n');
      }
      gate.resolve();
      expect(JSON.parse(decode(await reader.read()))).toEqual(finish);
      expect((await reader.read()).done).toBe(true);
      expect(nexts).toBe(2);
    });

    it('sends no heartbeats with heartbeatMs 0', async () => {
      const model = fakeModel(async function* () {
        yield hi;
        await new Promise(resolve => setTimeout(resolve, 60_000));
        yield finish;
      });
      const response = await createChatHandler({ model, stream: { heartbeatMs: 0 } })(postRequest(chatRequest()));
      const text = response.text();
      await jest.advanceTimersByTimeAsync(60_000);
      expect(await text).toBe(`${JSON.stringify(hi)}\n${JSON.stringify(finish)}\n`);
    });

    it('never commits early or sends heartbeats with Infinity', async () => {
      const model = fakeModel(async function* () {
        await new Promise(resolve => setTimeout(resolve, 3_600_000));
        yield hi;
        await new Promise(resolve => setTimeout(resolve, 3_600_000));
        yield finish;
      });
      const handler = createChatHandler({ model, stream: { commitAfterMs: Infinity, heartbeatMs: Infinity } });
      let response: Response | undefined;
      void handler(postRequest(chatRequest())).then(result => (response = result));
      await jest.advanceTimersByTimeAsync(3_599_999);
      expect(response).toBeUndefined();
      await jest.advanceTimersByTimeAsync(1);
      const text = response!.text();
      await jest.advanceTimersByTimeAsync(3_600_000);
      expect(await text).toBe(`${JSON.stringify(hi)}\n${JSON.stringify(finish)}\n`);
    });

    it('puts an error into the stream when the model ends without any event after the commit', async () => {
      const gate = deferred();
      const onError = jest.fn();
      const model = fakeModel(async function* () {
        await gate.promise;
      });
      const handler = createChatHandler({ model, onError, stream: { commitAfterMs: 1000, heartbeatMs: 0 } });
      let response: Response | undefined;
      void handler(postRequest(chatRequest())).then(result => (response = result));
      await jest.advanceTimersByTimeAsync(1000);
      expect(response?.status).toBe(200);
      const reader = response!.body!.getReader();
      expect(decode(await reader.read())).toBe('\n');
      const read = reader.read();
      gate.resolve();
      expect(JSON.parse(decode(await read))).toEqual({ type: 'error', message: MODEL_FAILED });
      expect((await reader.read()).done).toBe(true);
      expect(onError).toHaveBeenCalledWith(new Error('The model ended its answer without any event.'), undefined);
    });

    it('cleans up its timers when the client cancels during a heartbeat wait', async () => {
      const model = fakeModel(async function* (_request, { signal }) {
        yield hi;
        await aborted(signal);
      });
      const response = await createChatHandler({ model, stream: { heartbeatMs: 100 } })(postRequest(chatRequest()));
      const reader = response.body!.getReader();
      await reader.read();
      const read = reader.read();
      await flush();
      await reader.cancel();
      expect((await read).done).toBe(true);
      await flush();
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('hooks', () => {
    const usage: UpmadeChatUsage = { provider: 'fake', model: 'fake-model', inputTokens: 10, outputTokens: 5 };
    const retry: UpmadeChatRetry = { provider: 'fake', model: 'fake-model', reason: 'busy', status: 503, retryInMs: 1 };

    function reportingModel() {
      return fakeModel(async function* (_request, { onUsage, onRetry }) {
        onRetry?.(retry);
        yield hi;
        onUsage?.(usage);
        yield finish;
      });
    }

    it('forwards usage and retries with the context', async () => {
      const onUsage = jest.fn();
      const onRetry = jest.fn();
      const handler = createChatHandler<{ userId: string }>({ model: reportingModel(), onUsage, onRetry });
      const { events } = await readNdjson(await handler(postRequest(chatRequest()), { userId: 'u1' }));
      expect(events).toEqual([hi, finish]);
      expect(onUsage).toHaveBeenCalledWith(usage, { userId: 'u1' });
      expect(onRetry).toHaveBeenCalledWith(retry, { userId: 'u1' });
    });

    it('passes the context as undefined when there is none', async () => {
      const onUsage = jest.fn();
      await readNdjson(await createChatHandler({ model: reportingModel(), onUsage })(postRequest(chatRequest())));
      expect(onUsage).toHaveBeenCalledWith(usage, undefined);
    });

    it('sends errors of onUsage and onRetry to onError without breaking the answer', async () => {
      const thrown = new Error('budget store down');
      const rejected = new Error('budget store slow');
      const retryFailed = new Error('logger down');
      const onError = jest.fn();
      const handler = createChatHandler({
        model: reportingModel(),
        onError,
        onUsage: async () => {
          throw rejected;
        },
        onRetry: () => {
          throw retryFailed;
        },
      });
      expect((await readNdjson(await handler(postRequest(chatRequest())))).events).toEqual([hi, finish]);

      const syncHandler = createChatHandler({
        model: reportingModel(),
        onError,
        onUsage: () => {
          throw thrown;
        },
      });
      expect((await readNdjson(await syncHandler(postRequest(chatRequest())))).events).toEqual([hi, finish]);
      await flush();
      expect(onError).toHaveBeenCalledWith(rejected, undefined);
      expect(onError).toHaveBeenCalledWith(thrown, undefined);
      expect(onError).toHaveBeenCalledWith(retryFailed, undefined);
    });

    it('survives an onError that throws', async () => {
      const model = fakeModel(async function* () {
        yield hi;
        throw new Error('broken');
      });
      const onError = () => {
        throw new Error('logger down');
      };
      const { events } = await readNdjson(await createChatHandler({ model, onError })(postRequest(chatRequest())));
      expect(events).toEqual([hi, { type: 'error', message: MODEL_FAILED }]);
    });
  });
});
