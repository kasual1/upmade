import { errorResponse, isUpmadeChatError, MODEL_FAILED } from './errors';
import { createNodeHandler } from './node';
import type { UpmadeChatPart, UpmadeChatRequest, UpmadeChatStreamEvent, UpmadeChatToolResultPart } from './protocol';
import type { UpmadeChatContextArgs, UpmadeChatHandler, UpmadeChatHandlerOptions } from './types';
import {
  declaredLength,
  DEFAULT_MAX_BODY_BYTES,
  INVALID_BODY,
  isJsonContentType,
  NOT_JSON,
  parseBody,
  readBody,
  SERVER_FAILED,
  TOO_LARGE,
  validateChatRequest,
} from './validate';

const DEFAULT_COMMIT_AFTER_MS = 25_000;
const DEFAULT_HEARTBEAT_MS = 15_000;
/** The longest delay timers take; Node fires longer ones (e.g. `Infinity`) right away. */
const MAX_DELAY_MS = 2 ** 31 - 1;

const NDJSON_HEADERS = {
  'Content-Type': 'application/x-ndjson; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  // Lets nginx pass the events on as they come instead of buffering the answer.
  'X-Accel-Buffering': 'no',
};

/** What `handler.node()` builds on. Internal: not exported from the package. */
export interface ChatHandlerCore<C> {
  readonly maxBodyBytes: number;
  /** Answers a body that was already read. Never rejects. */
  respond(body: unknown, signal: AbortSignal, context: C): Promise<Response>;
  /** Passes an unexpected error to `onError`, which may not break anything. */
  report(error: unknown, context: C): void;
}

/** A settled `next()` of the model's events. */
type Outcome<T> = { ok: true; result: IteratorResult<T> } | { ok: false; error: unknown };

/**
 * Creates the chat endpoint: validates each request, asks the model and streams its answer back as
 * newline-delimited JSON. Call it with a Web `Request`, or use `.node()` with Node's request and response.
 */
export function createChatHandler<C = undefined>(options: UpmadeChatHandlerOptions<C>): UpmadeChatHandler<C> {
  if (!options || typeof options.model?.stream !== 'function') {
    throw new TypeError("createChatHandler() needs a model, e.g. { model: gemini('gemini-3-flash-preview') }.");
  }
  const core = createCore(options);
  const handler = (request: Request, ...args: UpmadeChatContextArgs<C>) => handle(core, request, args[0] as C);
  return Object.assign(handler, { node: createNodeHandler(core) }) as UpmadeChatHandler<C>;
}

/** Reads a Web request's body within the size limit and answers it. Never rejects. */
async function handle<C>(core: ChatHandlerCore<C>, request: Request, context: C): Promise<Response> {
  try {
    if (request.method !== 'POST') {
      const response = errorResponse('Send chat requests with POST.', 405);
      response.headers.set('Allow', 'POST');
      return response;
    }
    if (!isJsonContentType(request.headers.get('content-type'))) {
      // Browsers send other types from any site without asking first (no CORS preflight): never act on them.
      request.body?.cancel().catch(ignore);
      return errorResponse(NOT_JSON, 415);
    }
    const length = declaredLength(request.headers.get('content-length'));
    if (length !== undefined && length > core.maxBodyBytes) {
      request.body?.cancel().catch(ignore);
      return errorResponse(TOO_LARGE, 413);
    }
    if (request.bodyUsed) {
      core.report(
        new TypeError('The chat request body was already read. Pass the handler the request unread, or a clone.'),
        context,
      );
      return errorResponse(SERVER_FAILED, 500);
    }
    if (!request.body) {
      return errorResponse(INVALID_BODY, 400);
    }
    const reader = request.body.getReader();
    let bytes: Awaited<ReturnType<typeof readBody>>;
    try {
      bytes = await readBody(() => reader.read(), core.maxBodyBytes);
    } catch {
      // The upload broke off, e.g. because the client went away.
      return request.signal.aborted ? clientGone() : errorResponse(INVALID_BODY, 400);
    }
    if (bytes === 'too-large') {
      reader.cancel().catch(ignore);
      return errorResponse(TOO_LARGE, 413);
    }
    const parsed = bytes === 'invalid' ? undefined : parseBody(bytes);
    if (!parsed) {
      return errorResponse(INVALID_BODY, 400);
    }
    return await core.respond(parsed.value, request.signal, context);
  } catch (error) {
    core.report(error, context);
    return errorResponse(SERVER_FAILED, 500);
  }
}

function createCore<C>(options: UpmadeChatHandlerOptions<C>): ChatHandlerCore<C> {
  const limits = options.limits ?? {};
  const maxBodyBytes = limits.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const commitAfterMs = options.stream?.commitAfterMs ?? DEFAULT_COMMIT_AFTER_MS;
  const heartbeatMs = options.stream?.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;

  function report(error: unknown, context: C): void {
    try {
      const result: unknown = options.onError?.(error, context);
      // Typed void, but an async onError must not leave an unhandled rejection either.
      if (isThenable(result)) {
        result.then(undefined, ignore);
      }
    } catch {
      // A failing onError must not break the answer.
    }
  }

  /** Calls onUsage or onRetry for the model: their errors go to onError, never into the model's stream. */
  function callHook<T>(hook: ((value: T, context: C) => unknown) | undefined, value: T, context: C): void {
    if (!hook) {
      return;
    }
    try {
      const result = hook(value, context);
      if (isThenable(result)) {
        result.then(undefined, error => report(error, context));
      }
    } catch (error) {
      report(error, context);
    }
  }

  /** The message a user sees for a model error: generic unless `exposeProviderErrors` is on. */
  function messageOf(error: unknown): string {
    if (!isUpmadeChatError(error)) {
      return MODEL_FAILED;
    }
    if (options.exposeProviderErrors && typeof error.detail === 'string' && error.detail) {
      return error.detail;
    }
    return typeof error.message === 'string' && error.message ? error.message : MODEL_FAILED;
  }

  /** The answer to a model that failed before its first event. */
  function failure(error: unknown, context: C): Response {
    report(error, context);
    if (isUpmadeChatError(error)) {
      return errorResponse(messageOf(error), statusOf(error.status), retryAfterOf(error.retryAfter));
    }
    return errorResponse(MODEL_FAILED, 502);
  }

  async function respond(body: unknown, signal: AbortSignal, context: C): Promise<Response> {
    try {
      const invalid = validateChatRequest(body, limits);
      if (invalid) {
        return errorResponse(invalid, 400);
      }
      let request = withTextOutputs(body as UpmadeChatRequest);
      if (options.onRequest) {
        try {
          const replaced = await options.onRequest(request, context);
          if (replaced && typeof replaced === 'object') {
            request = replaced;
          }
        } catch (error) {
          // A refusal (rate limit, sign-in, …) is an answer, not a failure: no onError.
          if (isUpmadeChatError(error)) {
            return errorResponse(String(error.message), statusOf(error.status), retryAfterOf(error.retryAfter));
          }
          report(error, context);
          return errorResponse(SERVER_FAILED, 500);
        }
      }
      if (signal.aborted) {
        return clientGone();
      }
      return await answer(withInstructions(request, options.instructions), signal, context);
    } catch (error) {
      report(error, context);
      return errorResponse(SERVER_FAILED, 500);
    }
  }

  /** Asks the model and waits for its first event, at most `commitAfterMs`, so that early errors get a status. */
  async function answer(request: UpmadeChatRequest, outer: AbortSignal, context: C): Promise<Response> {
    // Aborted by the client (outer) or when the answer's body is cancelled (stop).
    const stop = new AbortController();
    const signal = AbortSignal.any([outer, stop.signal]);
    let iterator: AsyncIterator<UpmadeChatStreamEvent>;
    try {
      iterator = options.model
        .stream(request, {
          signal,
          onUsage: usage => callHook(options.onUsage, usage, context),
          onRetry: retry => callHook(options.onRetry, retry, context),
        })
        [Symbol.asyncIterator]();
    } catch (error) {
      return failure(error, context);
    }

    const pending = settle(iterator);
    let decide!: (value: Outcome<UpmadeChatStreamEvent> | 'commit' | 'abort') => void;
    const decided = new Promise<Outcome<UpmadeChatStreamEvent> | 'commit' | 'abort'>(resolve => (decide = resolve));
    pending.then(decide);
    const timer = later(commitAfterMs, () => decide('commit'));
    const onAbort = () => decide('abort');
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) {
      onAbort();
    }
    const first = await decided;
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);

    if (first === 'abort') {
      closeIterator(iterator);
      return clientGone();
    }
    if (first !== 'commit') {
      if (!first.ok) {
        return signal.aborted ? clientGone() : failure(first.error, context);
      }
      if (first.result.done) {
        return failure(new Error('The model ended its answer without any event.'), context);
      }
    }
    // Committed: from here on, errors go into the stream.
    return new Response(streamBody(iterator, pending, first === 'commit', signal, stop, context), {
      status: 200,
      headers: NDJSON_HEADERS,
    });
  }

  /**
   * The answer's body: one JSON line per event, pulled from the model as the client reads (backpressure), and an
   * empty line every `heartbeatMs` while the model is quiet, so that proxies keep the connection open.
   */
  function streamBody(
    iterator: AsyncIterator<UpmadeChatStreamEvent>,
    first: Promise<Outcome<UpmadeChatStreamEvent>>,
    committedByTimer: boolean,
    signal: AbortSignal,
    stop: AbortController,
    context: C,
  ): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder();
    const blank = encoder.encode('\n');
    // Committed by the timer: send a blank line right away, so that the status and headers go out now.
    let greet = committedByTimer;
    // The model's next event; after a heartbeat, the same one is awaited again.
    let next: Promise<Outcome<UpmadeChatStreamEvent>> | undefined = first;
    let ended = false;
    // Whether an event line went out: a model that ends without any after the timer committed must not look done.
    let sent = false;
    let heartbeat: ReturnType<typeof setTimeout> | undefined;
    let wake: (() => void) | undefined;

    const end = (controller: ReadableStreamDefaultController<Uint8Array>) => {
      ended = true;
      controller.close();
    };
    const line = (event: unknown) => encoder.encode(`${JSON.stringify(event)}\n`);

    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (ended) {
          return;
        }
        if (greet) {
          greet = false;
          controller.enqueue(blank);
          return;
        }
        try {
          next ??= settle(iterator);
          const reading = next;
          const outcome = await new Promise<Outcome<UpmadeChatStreamEvent> | 'heartbeat' | 'cancelled'>(resolve => {
            reading.then(resolve);
            wake = () => resolve('cancelled');
            if (heartbeatMs > 0) {
              heartbeat = later(heartbeatMs, () => resolve('heartbeat'));
            }
          });
          clearTimeout(heartbeat);
          wake = undefined;
          if (ended || outcome === 'cancelled') {
            return;
          }
          if (outcome === 'heartbeat') {
            controller.enqueue(blank);
            return;
          }
          next = undefined;
          if (!outcome.ok) {
            if (!signal.aborted) {
              // The answer has started: the error goes into the stream.
              report(outcome.error, context);
              controller.enqueue(line({ type: 'error', message: messageOf(outcome.error) }));
            }
            end(controller);
            return;
          }
          if (outcome.result.done) {
            if (!sent && !signal.aborted) {
              const error = new Error('The model ended its answer without any event.');
              report(error, context);
              controller.enqueue(line({ type: 'error', message: MODEL_FAILED }));
            }
            end(controller);
            return;
          }
          const event = outcome.result.value;
          controller.enqueue(line(event));
          sent = true;
          if (event?.type === 'finish' || event?.type === 'error') {
            // The answer is complete: let the model clean up instead of reading on.
            end(controller);
            closeIterator(iterator);
          }
        } catch (error) {
          // E.g. an event that isn't JSON-serializable.
          report(error, context);
          if (!ended) {
            controller.enqueue(line({ type: 'error', message: MODEL_FAILED }));
            end(controller);
            stop.abort();
            closeIterator(iterator);
          }
        }
      },
      cancel() {
        // The client went away: stop the model.
        ended = true;
        clearTimeout(heartbeat);
        wake?.();
        stop.abort();
        closeIterator(iterator);
      },
    });
  }

  return { maxBodyBytes, respond, report };
}

/** The request with the server's instructions after the client's. */
function withInstructions(request: UpmadeChatRequest, serverInstructions: string | undefined): UpmadeChatRequest {
  const instructions = [request.instructions, serverInstructions]
    .map(text => (typeof text === 'string' ? text.trim() : ''))
    .filter(Boolean)
    .join('\n\n');
  const result = { ...request };
  if (instructions) {
    result.instructions = instructions;
  } else {
    delete result.instructions;
  }
  return result;
}

/**
 * The request with every tool result's output as text. The session sends none when a tool returned `undefined`,
 * and keeps that result in its history: refusing it would break every later request of the conversation. Copies
 * what it changes, so that a body a framework parsed (`req.body`) stays as it was.
 */
function withTextOutputs(request: UpmadeChatRequest): UpmadeChatRequest {
  const needsText = (part: UpmadeChatPart): part is UpmadeChatToolResultPart =>
    part.type === 'tool-result' && typeof part.output !== 'string';
  if (!request.messages.some(message => message.parts.some(needsText))) {
    return request;
  }
  return {
    ...request,
    messages: request.messages.map(message =>
      message.parts.some(needsText)
        ? {
            ...message,
            parts: message.parts.map(part =>
              needsText(part) ? { ...part, output: JSON.stringify(part.output ?? null) ?? 'null' } : part,
            ),
          }
        : message,
    ),
  };
}

/** The model's next event as an outcome that never rejects, also when `next()` throws right away. */
function settle<T>(iterator: AsyncIterator<T>): Promise<Outcome<T>> {
  try {
    return Promise.resolve(iterator.next()).then(
      result => ({ ok: true, result }),
      error => ({ ok: false, error }),
    );
  } catch (error) {
    return Promise.resolve({ ok: false, error });
  }
}

/** Lets the model's generator run its `finally` blocks, without waiting for it. */
function closeIterator(iterator: AsyncIterator<unknown>): void {
  try {
    const result = iterator.return?.();
    if (isThenable(result)) {
      result.then(undefined, ignore);
    }
  } catch {
    // The model's cleanup failed; the answer is over either way.
  }
}

/** `setTimeout`, or no timer for a delay that never comes, e.g. `Infinity`. */
function later(ms: number, callback: () => void): ReturnType<typeof setTimeout> | undefined {
  return ms <= MAX_DELAY_MS ? setTimeout(callback, Math.max(0, ms)) : undefined;
}

/** The client went away: nobody reads this answer. 499 is nginx's "client closed request". */
function clientGone(): Response {
  return new Response(null, { status: 499 });
}

function statusOf(status: unknown): number {
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
}

function retryAfterOf(retryAfter: unknown): number | undefined {
  return typeof retryAfter === 'number' && Number.isFinite(retryAfter) && retryAfter >= 0
    ? Math.ceil(retryAfter)
    : undefined;
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as { then?: unknown } | null)?.then === 'function';
}

function ignore(): void {
  // Nothing to do.
}
