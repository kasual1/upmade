// Helpers for the specs. Not part of the build.
import type { UpmadeChatRequest, UpmadeChatStreamEvent } from './protocol';
import type { UpmadeChatModel, UpmadeChatModelStreamOptions } from './types';

export interface FakeModel extends UpmadeChatModel {
  /** Every call to `stream()`, in order. */
  readonly calls: { request: UpmadeChatRequest; options: UpmadeChatModelStreamOptions }[];
  /** The request of the last call. */
  readonly request: UpmadeChatRequest | undefined;
  /** The options of the last call. */
  readonly options: UpmadeChatModelStreamOptions | undefined;
}

/** A model that answers with an async generator function and records what it was called with. */
export function fakeModel(
  fn: (request: UpmadeChatRequest, options: UpmadeChatModelStreamOptions) => AsyncIterable<UpmadeChatStreamEvent>,
): FakeModel {
  const calls: FakeModel['calls'] = [];
  return {
    provider: 'fake',
    model: 'fake-model',
    calls,
    get request() {
      return calls[calls.length - 1]?.request;
    },
    get options() {
      return calls[calls.length - 1]?.options;
    },
    stream(request, options) {
      calls.push({ request, options });
      return fn(request, options);
    },
  };
}

/** A valid chat request. */
export function chatRequest(overrides: Partial<UpmadeChatRequest> = {}): UpmadeChatRequest {
  return {
    version: 1,
    instructions: 'Draw things.',
    mode: 'user',
    messages: [{ role: 'user', parts: [{ type: 'text', text: 'Draw a box' }] }],
    tools: [
      {
        name: 'create_shape',
        description: 'Creates a shape',
        inputSchema: { type: 'object', properties: {} },
      },
    ],
    ...overrides,
  };
}

/** Reads an NDJSON answer: its events (blank lines skipped) and its raw text. */
export async function readNdjson(response: Response): Promise<{ events: UpmadeChatStreamEvent[]; text: string }> {
  const text = await response.text();
  const events = text
    .split('\n')
    .filter(line => line.trim())
    .map(line => JSON.parse(line) as UpmadeChatStreamEvent);
  return { events, text };
}

/** A POST of `body` as JSON to the chat endpoint. */
export function postRequest(body: unknown, init: RequestInit = {}): Request {
  return new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    ...init,
  });
}

/** A promise with its resolve function, e.g. to wait for a model to see an abort. */
export function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => (resolve = r));
  return { promise, resolve };
}

/** Resolves when the signal aborts. */
export function aborted(signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal.aborted) {
      resolve();
    } else {
      signal.addEventListener('abort', () => resolve(), { once: true });
    }
  });
}
