import { EventEmitter } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MODEL_FAILED } from './errors';
import { createChatHandler } from './handler';
import type { UpmadeChatStreamEvent } from './protocol';
import { aborted, chatRequest, deferred, fakeModel } from './test-utils';
import type { UpmadeNodeRequest } from './types';

const hi: UpmadeChatStreamEvent = { type: 'text-delta', text: 'Hi' };
const finish: UpmadeChatStreamEvent = { type: 'finish', stopReason: 'end' };
const ndjson = `${JSON.stringify(hi)}\n${JSON.stringify(finish)}\n`;

function hiModel() {
  return fakeModel(async function* () {
    yield hi;
    yield finish;
  });
}

/** The parts of `http.ServerResponse` that `node()` uses, recording what it gets. */
class FakeResponse extends EventEmitter {
  statusCode = 200;
  headersSent = false;
  writableEnded = false;
  writableFinished = false;
  destroyed = false;
  readonly headers: Record<string, unknown> = {};
  readonly chunks: Uint8Array[] = [];
  /** What `write()` returns, or throws. */
  writeResult: boolean | Error = true;

  setHeader(name: string, value: unknown): this {
    if (this.headersSent) {
      throw new Error('Cannot set headers after they are sent.');
    }
    this.headers[name.toLowerCase()] = value;
    return this;
  }

  flushHeaders(): void {
    this.headersSent = true;
  }

  write(chunk: Uint8Array): boolean {
    if (this.writeResult instanceof Error) {
      throw this.writeResult;
    }
    this.headersSent = true;
    this.chunks.push(chunk);
    return this.writeResult;
  }

  end(): this {
    this.headersSent = true;
    this.writableEnded = true;
    this.writableFinished = true;
    return this;
  }

  get text(): string {
    return this.chunks.map(chunk => new TextDecoder().decode(chunk)).join('');
  }
}

/** A request whose body was already parsed (or read) by the framework. */
function parsedRequest(body: unknown): UpmadeNodeRequest {
  return { headers: { 'content-type': 'application/json' }, body };
}

/** A request with a raw body, read in these chunks. */
function rawRequest(
  chunks: (string | Uint8Array)[],
  headers: Record<string, string> = { 'content-type': 'application/json' },
): UpmadeNodeRequest {
  return {
    headers,
    async *[Symbol.asyncIterator]() {
      yield* chunks;
    },
  };
}

/** A request with a raw body that records whether it was read. */
function countingRequest(body: string, extra: Partial<UpmadeNodeRequest> = {}) {
  const state = { iterated: false };
  const request: UpmadeNodeRequest = {
    headers: { 'content-type': 'application/json' },
    ...extra,
    async *[Symbol.asyncIterator]() {
      state.iterated = true;
      yield body;
    },
  };
  return Object.assign(state, { request });
}

/** A request whose only message is a tool result with this output. */
function toolResultRequest(output?: unknown) {
  return chatRequest({
    messages: [{ role: 'tool', parts: [{ type: 'tool-result', toolCallId: 'c1', name: 'draw', output } as never] }],
  });
}

/** Waits until a condition holds, letting I/O and promises run in between. */
async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
  expect(condition()).toBe(true);
}

describe('handler.node()', () => {
  describe('with node:http', () => {
    let server: Server | undefined;

    async function listen(handle: (req: IncomingMessage, res: ServerResponse) => void): Promise<string> {
      server = createServer(handle);
      await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
      return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/chat`;
    }

    afterEach(async () => {
      server?.closeAllConnections();
      await new Promise(resolve => server?.close(resolve));
      server = undefined;
    });

    const post = (url: string, init: RequestInit = {}) =>
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(chatRequest()),
        ...init,
      });

    it('streams the answer as NDJSON', async () => {
      const chat = createChatHandler<{ userId: string }>({ model: hiModel() });
      const done = deferred();
      const url = await listen((req, res) => void chat.node(req, res, { userId: 'u1' }).then(done.resolve));
      const response = await post(url);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8');
      expect(response.headers.get('cache-control')).toBe('no-cache, no-transform');
      expect(response.headers.get('x-accel-buffering')).toBe('no');
      expect(await response.text()).toBe(ndjson);
      await done.promise;
    });

    it('answers errors as JSON', async () => {
      const chat = createChatHandler({ model: hiModel() });
      const url = await listen((req, res) => void chat.node(req, res));
      const response = await post(url, { body: JSON.stringify({ version: 2 }) });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: { message: 'Unsupported chat protocol version (expected 1).' } });
    });

    it('aborts the model when the client goes away while it streams', async () => {
      const streaming = deferred<AbortSignal>();
      const model = fakeModel(async function* (_request, { signal }) {
        yield hi;
        streaming.resolve(signal);
        await aborted(signal);
      });
      const chat = createChatHandler({ model });
      const done = deferred();
      const url = await listen((req, res) => void chat.node(req, res).then(done.resolve));
      const client = new AbortController();
      const response = await post(url, { signal: client.signal });
      const reader = response.body!.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toBe(`${JSON.stringify(hi)}\n`);
      const signal = await streaming.promise;
      client.abort();
      await aborted(signal);
      await done.promise;
    });

    it('aborts the model when the client goes away before the first event', async () => {
      const started = deferred<AbortSignal>();
      const onError = jest.fn();
      const model = fakeModel(async function* (_request, { signal }) {
        started.resolve(signal);
        await aborted(signal);
        throw signal.reason;
      });
      const chat = createChatHandler({ model, onError });
      const done = deferred();
      const url = await listen((req, res) => void chat.node(req, res).then(done.resolve));
      const client = new AbortController();
      const response = post(url, { signal: client.signal });
      const signal = await started.promise;
      client.abort();
      await expect(response).rejects.toThrow();
      await aborted(signal);
      await done.promise;
      expect(onError).not.toHaveBeenCalled();
    });

    it('answers 415 to text/plain, which browsers send cross-site without a preflight', async () => {
      const model = hiModel();
      const chat = createChatHandler({ model });
      const url = await listen((req, res) => void chat.node(req, res));
      const response = await post(url, { headers: { 'content-type': 'text/plain' } });
      expect(response.status).toBe(415);
      expect(await response.json()).toEqual({
        error: { message: 'Send chat requests as JSON (Content-Type: application/json).' },
      });
      expect(model.calls).toHaveLength(0);
    });
  });

  describe('bodies', () => {
    it('uses a body that a parser already read', async () => {
      const model = hiModel();
      const res = new FakeResponse();
      await createChatHandler({ model }).node(parsedRequest(chatRequest()), res);
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('application/x-ndjson; charset=utf-8');
      expect(res.text).toBe(ndjson);
      expect(res.writableEnded).toBe(true);
      expect(model.request).toEqual(chatRequest());
    });

    it.each([
      ['text', JSON.stringify(chatRequest())],
      ['a Buffer', Buffer.from(JSON.stringify(chatRequest()))],
    ])('parses a body read as %s', async (_name, body) => {
      const res = new FakeResponse();
      await createChatHandler({ model: hiModel() }).node(parsedRequest(body), res);
      expect(res.statusCode).toBe(200);
      expect(res.text).toBe(ndjson);
    });

    it.each([
      ['text', '{"version":'],
      ['a Buffer', Buffer.from('not json')],
      ['empty text', ''],
    ])('answers 400 to a body read as %s that is not JSON', async (_name, body) => {
      const res = new FakeResponse();
      await createChatHandler({ model: hiModel() }).node(parsedRequest(body), res);
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.text)).toEqual({ error: { message: 'The body must be a JSON chat request.' } });
    });

    it('prefers the body passed in the options', async () => {
      const model = hiModel();
      const res = new FakeResponse();
      const request = chatRequest({ instructions: 'From the options.' });
      await createChatHandler({ model }).node(parsedRequest('not json'), res, undefined, { body: request });
      expect(res.statusCode).toBe(200);
      expect(model.request?.instructions).toBe('From the options.');
    });

    it('reads the raw body when nothing parsed it', async () => {
      const json = JSON.stringify(chatRequest());
      const res = new FakeResponse();
      await createChatHandler({ model: hiModel() }).node(
        rawRequest([json.slice(0, 10), Buffer.from(json.slice(10))]),
        res,
      );
      expect(res.statusCode).toBe(200);
      expect(res.text).toBe(ndjson);
    });

    it('answers 413 when the raw body grows over the limit, and closes the connection', async () => {
      const model = hiModel();
      const res = new FakeResponse();
      const chat = createChatHandler({ model, limits: { maxBodyBytes: 10 } });
      await chat.node(rawRequest(['x'.repeat(8), 'x'.repeat(8), 'x'.repeat(8)]), res);
      expect(res.statusCode).toBe(413);
      expect(res.headers.connection).toBe('close');
      expect(model.calls).toHaveLength(0);
    });

    it('answers 413 when the Content-Length is over the limit, without reading the body', async () => {
      const model = hiModel();
      const res = new FakeResponse();
      const chat = createChatHandler({ model, limits: { maxBodyBytes: 1000 } });
      // A small, valid body: only the declared length is over the limit.
      const upload = countingRequest(JSON.stringify(chatRequest()), {
        headers: { 'content-type': 'application/json', 'content-length': '1000000' },
      });
      await chat.node(upload.request, res);
      expect(res.statusCode).toBe(413);
      expect(res.headers.connection).toBe('close');
      expect(JSON.parse(res.text)).toEqual({ error: { message: 'The request is too large.' } });
      expect(upload.iterated).toBe(false);
      expect(model.calls).toHaveLength(0);
    });

    it('answers 413 when a body read as a Buffer is over the limit', async () => {
      const res = new FakeResponse();
      const chat = createChatHandler({ model: hiModel(), limits: { maxBodyBytes: 10 } });
      await chat.node(parsedRequest(Buffer.from(JSON.stringify(chatRequest()))), res);
      expect(res.statusCode).toBe(413);
    });

    it('answers 400 when there is no body at all', async () => {
      const res = new FakeResponse();
      await createChatHandler({ model: hiModel() }).node({ headers: { 'content-type': 'application/json' } }, res);
      expect(res.statusCode).toBe(400);
    });

    describe('content types', () => {
      const notJson = { error: { message: 'Send chat requests as JSON (Content-Type: application/json).' } };

      it.each([
        ['a parsed body', (headers: UpmadeNodeRequest['headers']) => ({ headers, body: chatRequest() }), undefined],
        // Fastify parses text/plain into a string by default.
        [
          'text',
          (headers: UpmadeNodeRequest['headers']) => ({ headers, body: JSON.stringify(chatRequest()) }),
          undefined,
        ],
        ['the options’ body', (headers: UpmadeNodeRequest['headers']) => ({ headers }), { body: chatRequest() }],
      ])('answers 415 to %s sent as text/plain', async (_name, request, init) => {
        const model = hiModel();
        const onError = jest.fn();
        const res = new FakeResponse();
        await createChatHandler({ model, onError }).node(
          request({ 'content-type': 'text/plain' }),
          res,
          undefined,
          init,
        );
        expect(res.statusCode).toBe(415);
        expect(JSON.parse(res.text)).toEqual(notJson);
        expect(model.calls).toHaveLength(0);
        expect(onError).not.toHaveBeenCalled();
      });

      it('answers 415 to a raw body sent as text/plain, without reading it, and closes the connection', async () => {
        const model = hiModel();
        const res = new FakeResponse();
        const upload = countingRequest(JSON.stringify(chatRequest()), { headers: { 'content-type': 'text/plain' } });
        await createChatHandler({ model }).node(upload.request, res);
        expect(res.statusCode).toBe(415);
        expect(res.headers.connection).toBe('close');
        expect(upload.iterated).toBe(false);
        expect(model.calls).toHaveLength(0);
      });

      it('answers 415 without a Content-Type', async () => {
        const model = hiModel();
        const res = new FakeResponse();
        await createChatHandler({ model }).node({ headers: {}, body: chatRequest() }, res);
        expect(res.statusCode).toBe(415);
        expect(JSON.parse(res.text)).toEqual(notJson);
        expect(model.calls).toHaveLength(0);
      });

      it.each(['application/json; charset=utf-8', 'application/vnd.api+json', 'Application/JSON'])(
        'takes a body sent as %s',
        async type => {
          const res = new FakeResponse();
          await createChatHandler({ model: hiModel() }).node(
            { headers: { 'content-type': type }, body: chatRequest() },
            res,
          );
          expect(res.statusCode).toBe(200);
          expect(res.text).toBe(ndjson);
        },
      );
    });

    describe('parsed bodies', () => {
      const size = new TextEncoder().encode(JSON.stringify(chatRequest())).byteLength;

      it('answers 413 to a parsed body over the limit', async () => {
        const model = hiModel();
        const res = new FakeResponse();
        await createChatHandler({ model, limits: { maxBodyBytes: size - 1 } }).node(parsedRequest(chatRequest()), res);
        expect(res.statusCode).toBe(413);
        expect(JSON.parse(res.text)).toEqual({ error: { message: 'The request is too large.' } });
        expect(model.calls).toHaveLength(0);
      });

      it('answers 413 to a body in the options over the limit', async () => {
        const model = hiModel();
        const res = new FakeResponse();
        const chat = createChatHandler({ model, limits: { maxBodyBytes: size - 1 } });
        await chat.node({ headers: { 'content-type': 'application/json' } }, res, undefined, { body: chatRequest() });
        expect(res.statusCode).toBe(413);
        expect(model.calls).toHaveLength(0);
      });

      it('takes a parsed body just under the limit', async () => {
        const res = new FakeResponse();
        const chat = createChatHandler({ model: hiModel(), limits: { maxBodyBytes: size } });
        await chat.node({ headers: { 'content-type': 'application/json' } }, res, undefined, { body: chatRequest() });
        expect(res.statusCode).toBe(200);
        expect(res.text).toBe(ndjson);
      });

      it('answers 413 to a parsed body whose Content-Length is over the limit', async () => {
        const model = hiModel();
        const res = new FakeResponse();
        const request = {
          headers: { 'content-type': 'application/json', 'content-length': '1000000' },
          body: chatRequest(),
        };
        await createChatHandler({ model, limits: { maxBodyBytes: 1000 } }).node(request, res);
        expect(res.statusCode).toBe(413);
        expect(model.calls).toHaveLength(0);
      });

      it('answers 400 to a parsed body that is not JSON', async () => {
        const model = hiModel();
        const onError = jest.fn();
        const body: Record<string, unknown> = { ...chatRequest() };
        body.self = body;
        const res = new FakeResponse();
        await createChatHandler({ model, onError }).node(parsedRequest(body), res);
        expect(res.statusCode).toBe(400);
        expect(JSON.parse(res.text)).toEqual({ error: { message: 'The body must be a JSON chat request.' } });
        expect(model.calls).toHaveLength(0);
        expect(onError).not.toHaveBeenCalled();
      });

      it('reads the raw body behind Express 4’s empty placeholder', async () => {
        // body-parser 1.x sets req.body = {} before it checks the content type, and leaves the stream unread.
        const res = new FakeResponse();
        const upload = countingRequest(JSON.stringify(chatRequest()), { body: {}, readableDidRead: false });
        await createChatHandler({ model: hiModel() }).node(upload.request, res);
        expect(upload.iterated).toBe(true);
        expect(res.statusCode).toBe(200);
        expect(res.text).toBe(ndjson);
      });

      it('takes an empty parsed body as it is once the raw body was read', async () => {
        const res = new FakeResponse();
        const upload = countingRequest(JSON.stringify(chatRequest()), { body: {}, readableDidRead: true });
        await createChatHandler({ model: hiModel() }).node(upload.request, res);
        expect(upload.iterated).toBe(false);
        expect(res.statusCode).toBe(400);
        expect(JSON.parse(res.text)).toEqual({ error: { message: 'Unsupported chat protocol version (expected 1).' } });
      });

      it('turns tool results without output into text without changing req.body', async () => {
        const model = hiModel();
        const res = new FakeResponse();
        const body = toolResultRequest(undefined);
        await createChatHandler({ model }).node(parsedRequest(body), res);
        expect(res.statusCode).toBe(200);
        expect(model.request?.messages[0].parts[0]).toMatchObject({ type: 'tool-result', output: 'null' });
        expect(body).toEqual(toolResultRequest(undefined));
        expect((body.messages[0].parts[0] as { output?: unknown }).output).toBeUndefined();
      });
    });
  });

  describe('responses', () => {
    it('waits for drain when the response is full', async () => {
      const res = new FakeResponse();
      res.writeResult = false;
      const node = createChatHandler({ model: hiModel() }).node(parsedRequest(chatRequest()), res);
      await until(() => res.chunks.length === 1);
      await new Promise(resolve => setImmediate(resolve));
      expect(res.chunks).toHaveLength(1);
      res.emit('drain');
      await until(() => res.chunks.length === 2);
      expect(res.writableEnded).toBe(false);
      res.emit('drain');
      await node;
      expect(res.text).toBe(ndjson);
      expect(res.writableEnded).toBe(true);
      expect(res.listenerCount('drain')).toBe(0);
      expect(res.listenerCount('close')).toBe(0);
      expect(res.listenerCount('error')).toBe(0);
    });

    it('stops and aborts the model when the response closes while it waits for drain', async () => {
      const model = fakeModel(async function* (_request, { signal }) {
        yield hi;
        await aborted(signal);
      });
      const res = new FakeResponse();
      res.writeResult = false;
      const node = createChatHandler({ model }).node(parsedRequest(chatRequest()), res);
      await until(() => res.chunks.length === 1);
      res.destroyed = true;
      res.emit('close');
      await node;
      expect(model.options?.signal.aborted).toBe(true);
    });

    it('answers 502 as JSON when the model fails right away', async () => {
      const onError = jest.fn();
      const model = {
        provider: 'fake',
        model: 'fake-model',
        stream(): AsyncIterable<UpmadeChatStreamEvent> {
          throw new Error('no key');
        },
      };
      const res = new FakeResponse();
      await expect(
        createChatHandler({ model, onError }).node(parsedRequest(chatRequest()), res),
      ).resolves.toBeUndefined();
      expect(res.statusCode).toBe(502);
      expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
      expect(JSON.parse(res.text)).toEqual({ error: { message: MODEL_FAILED } });
      expect(onError).toHaveBeenCalledWith(new Error('no key'), undefined);
    });

    it('resolves and tells onError when write() throws', async () => {
      const failure = new Error('write EPIPE');
      const onError = jest.fn();
      const model = fakeModel(async function* (_request, { signal }) {
        yield hi;
        await aborted(signal);
      });
      const res = new FakeResponse();
      res.writeResult = failure;
      const chat = createChatHandler<{ userId: string }>({ model, onError });
      await expect(chat.node(parsedRequest(chatRequest()), res, { userId: 'u1' })).resolves.toBeUndefined();
      expect(onError).toHaveBeenCalledWith(failure, { userId: 'u1' });
      expect(res.writableEnded).toBe(true);
      // The body was cancelled: the model stops.
      expect(model.options?.signal.aborted).toBe(true);
    });

    it('resolves when even the error answer fails, and stops the model', async () => {
      const cleaned = deferred();
      const model = fakeModel(async function* () {
        try {
          yield hi;
          yield finish;
        } finally {
          cleaned.resolve();
        }
      });
      const res = new FakeResponse();
      // E.g. ERR_HTTP_HEADERS_SENT, after the model's first event committed the answer.
      res.setHeader = () => {
        throw new Error('broken');
      };
      await expect(createChatHandler({ model }).node(parsedRequest(chatRequest()), res)).resolves.toBeUndefined();
      expect(res.writableEnded).toBe(true);
      expect(model.options?.signal.aborted).toBe(true);
      // The model's generator ran its finally block.
      await cleaned.promise;
    });

    it('does nothing for a response that is already closed', async () => {
      const model = hiModel();
      const res = new FakeResponse();
      res.destroyed = true;
      await createChatHandler({ model }).node(parsedRequest(chatRequest()), res);
      expect(model.calls).toHaveLength(0);
      expect(res.chunks).toHaveLength(0);
    });
  });
});
