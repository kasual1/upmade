/*
 * Test helpers for the provider specs: fake provider answers, a recording fetch and stream collectors. Test-only:
 * tsconfig.build.json leaves this file out of the package.
 */
import type { UpmadeChatRequest, UpmadeChatStreamEvent } from '../../protocol';
import type { UpmadeChatModel, UpmadeChatModelStreamOptions } from '../../types';

export interface SseInit {
  status?: number;
  headers?: Record<string, string>;
  /** Send `events` as they are (strings or bytes), e.g. to test line endings split across chunks. */
  raw?: boolean;
  /** Called when the reader cancels the body, e.g. because it stopped early. */
  onCancel?(): void;
}

/**
 * A `text/event-stream` answer whose body arrives one event per chunk, as `data: <JSON>\n\n`. With `raw`, each
 * entry of `events` is one chunk as it is.
 */
export function sseResponse(events: readonly unknown[], init: SseInit = {}): Response {
  const encoder = new TextEncoder();
  const chunks = events.map(event => {
    if (!init.raw) {
      return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
    }
    return event instanceof Uint8Array ? event : encoder.encode(String(event));
  });
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index++]);
      } else {
        controller.close();
      }
    },
    cancel() {
      init.onCancel?.();
    },
  });
  return new Response(body, {
    status: init.status ?? 200,
    headers: { 'content-type': 'text/event-stream', ...init.headers },
  });
}

/** A JSON answer, e.g. a provider's error. */
export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/** A fetch call as the mock saw it. */
export interface FetchCall {
  url: string;
  init: RequestInit;
  /** `init.headers`, which the provider code passes as a plain object. */
  headers: Record<string, string>;
  /** The JSON body, parsed (`any`, so that specs can reach into it). */
  body: any;
  signal?: AbortSignal;
}

/** What the mock answers a call with: a response, an error to reject with, or a function of the call. */
export type FetchReply = Response | Error | ((call: FetchCall) => Response | Promise<Response>);

export type FetchMock = jest.MockedFunction<typeof fetch> & {
  /** The calls so far, with their parsed bodies. */
  calls: FetchCall[];
  /** Queues more replies. */
  reply(...replies: FetchReply[]): FetchMock;
};

/**
 * A `fetch` that answers from a queue, one reply per call, and records each call. A call without a queued reply
 * rejects, and so does a call whose signal is already aborted.
 */
export function mockFetch(...replies: FetchReply[]): FetchMock {
  const queue = [...replies];
  const calls: FetchCall[] = [];
  const fn = jest.fn(async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const call: FetchCall = {
      url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      init,
      headers: { ...(init.headers as Record<string, string> | undefined) },
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      signal: init.signal ?? undefined,
    };
    calls.push(call);
    const reply = queue.shift();
    if (reply === undefined) {
      throw new Error(`Unexpected fetch call #${calls.length} to ${call.url}.`);
    }
    if (call.signal?.aborted) {
      throw call.signal.reason;
    }
    if (reply instanceof Error) {
      throw reply;
    }
    return typeof reply === 'function' ? reply(call) : reply;
  }) as unknown as FetchMock;
  fn.calls = calls;
  fn.reply = (...more) => {
    queue.push(...more);
    return fn;
  };
  return fn;
}

/** A reply that never comes: the call only ends, rejecting, when its signal aborts (e.g. the headers timeout). */
export function neverAnswers(call: FetchCall): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const signal = call.signal;
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

/** Reads an async iterable to the end. */
export async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const items: T[] = [];
  for await (const item of iterable) {
    items.push(item);
  }
  return items;
}

/** Runs one model step to the end, with a fresh `AbortController` unless `options.signal` is given. */
export function streamModel(
  model: UpmadeChatModel,
  request: UpmadeChatRequest,
  options: Partial<UpmadeChatModelStreamOptions> = {},
): Promise<UpmadeChatStreamEvent[]> {
  return collect(model.stream(request, { signal: new AbortController().signal, ...options }));
}

/** The error a promise rejects with; fails the test when it resolves. */
export async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject, but it resolved.');
}

/** A valid chat request: one user message and no tools, with `overrides` on top. */
export function chatRequest(overrides: Partial<UpmadeChatRequest> = {}): UpmadeChatRequest {
  return {
    version: 1,
    mode: 'user',
    messages: [{ role: 'user', parts: [{ type: 'text', text: 'Draw a box' }] }],
    tools: [],
    ...overrides,
  };
}

/** Fake timers that keep Response bodies readable: those are read with real microtasks and immediates. */
export function useFakeTimers(): void {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
}

/** Takes the first event of a step, then stops reading, as the handler does when the client goes away. */
export async function firstEventThenStop<T>(events: AsyncIterable<T>): Promise<T | undefined> {
  const iterator = events[Symbol.asyncIterator]();
  const { value, done } = await iterator.next();
  await iterator.return?.();
  return done ? undefined : value;
}

/** An object nested `depth` levels deep, built without recursion: deeper than `JSON.stringify` can go. */
export function deeplyNested(depth: number): Record<string, unknown> {
  let value: Record<string, unknown> = {};
  for (let level = 0; level < depth; level++) {
    value = { items: value };
  }
  return value;
}
