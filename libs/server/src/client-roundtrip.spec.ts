// The browser's real transport against this handler: catches protocol drift between @upmade/core and this package.
import { UpmadeChatError } from './errors';
import { createChatHandler } from './handler';
import type { UpmadeChatRequest, UpmadeChatStreamEvent } from './protocol';
import { chatRequest, fakeModel } from './test-utils';
import type { UpmadeChatHandlerOptions } from './types';

/** What this spec uses of core's `http-transport.ts`. */
interface CoreHttpTransport {
  createHttpTransport(options: {
    url: string;
    fetch: typeof fetch;
  }): (
    request: UpmadeChatRequest,
    options: { signal: AbortSignal },
  ) => Promise<AsyncIterable<UpmadeChatStreamEvent> | object> | AsyncIterable<UpmadeChatStreamEvent>;
  UpmadeChatHttpError: new (status: number, body: string, message: string) => Error & { status: number; body: string };
}

// Loaded by a path tsc doesn't follow: a type import would pull all of @upmade/core into this package's strict type
// check. Core's own types are checked against ours in compat/protocol.compat.ts; ts-jest still compiles this file.
const CORE_TRANSPORT = '../../core/src/classes/chat/http-transport';
const { createHttpTransport, UpmadeChatHttpError } = jest.requireActual<CoreHttpTransport>(CORE_TRANSPORT);

const request = chatRequest();

const events: UpmadeChatStreamEvent[] = [
  { type: 'text-delta', text: 'On it.' },
  { type: 'tool-call-start', id: 'call-1', name: 'create_shape' },
  { type: 'tool-call-delta', id: 'call-1', inputDelta: '{"x":' },
  { type: 'tool-call-delta', id: 'call-1', inputDelta: '1}' },
  {
    type: 'part',
    part: { type: 'tool-call', id: 'call-1', name: 'create_shape', input: { x: 1 }, providerData: { fake: { a: 1 } } },
  },
  { type: 'finish', stopReason: 'tool-calls', providerData: { fake: { id: 'msg-1' } } },
];

/** The transport as an app sets it up, talking to the handler instead of the network. Records the raw answers. */
function transportFor(options: UpmadeChatHandlerOptions) {
  const handler = createChatHandler(options);
  const raw: Promise<string>[] = [];
  const transport = createHttpTransport({
    url: 'http://localhost/api/chat',
    fetch: async (url, init) => {
      const response = await handler(new Request(url, init));
      raw.push(response.clone().text());
      return response;
    },
  });
  return Object.assign(transport, { raw });
}

describe('createHttpTransport() against the handler', () => {
  it('yields exactly the model’s events, skipping heartbeats', async () => {
    const model = fakeModel(async function* () {
      for (const event of events) {
        // Quiet long enough for heartbeats in between.
        await new Promise(resolve => setTimeout(resolve, 12));
        yield event;
      }
    });
    const transport = transportFor({ model, stream: { commitAfterMs: 5, heartbeatMs: 2 } });
    const answer = await transport(request, { signal: new AbortController().signal });
    const received: UpmadeChatStreamEvent[] = [];
    for await (const event of answer as AsyncIterable<UpmadeChatStreamEvent>) {
      received.push(event);
    }
    expect(received).toEqual(events);
    expect(model.request).toEqual(chatRequest());
    // The answer did have heartbeats for the transport to skip.
    expect(await transport.raw[0]).toMatch(/^\n+\{.*\n\n/s);
  });

  it('turns a refusal from onRequest into an UpmadeChatHttpError', async () => {
    const transport = transportFor({
      model: fakeModel(async function* () {
        yield { type: 'finish' };
      }),
      onRequest: () => {
        throw new UpmadeChatError('You have used up the chat for now.', 429, { retryAfter: 30 });
      },
    });
    const failure = await Promise.resolve(transport(request, { signal: new AbortController().signal })).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(UpmadeChatHttpError);
    const httpError = failure as InstanceType<typeof UpmadeChatHttpError>;
    expect(httpError.status).toBe(429);
    expect(httpError.message).toMatch(/: You have used up the chat for now\.$/);
    expect(JSON.parse(httpError.body)).toEqual({
      error: { message: 'You have used up the chat for now.', retryAfter: 30 },
    });
  });
});
