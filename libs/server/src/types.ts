import type { UpmadeChatRequest, UpmadeChatStreamEvent } from './protocol';

/** Tokens one model step used, as the provider reported them. */
export interface UpmadeChatUsage {
  /** e.g. `'gemini'`. */
  provider: string;
  /** The model that answered, which can be a fallback model. */
  model: string;
  /** All input tokens, cached ones included. */
  inputTokens: number;
  /** Output tokens, reasoning included. */
  outputTokens: number;
  /** The part of `inputTokens` read from the provider's cache. */
  cachedInputTokens?: number;
}

/** A provider call that failed and is tried again, or a model that is given up for the next fallback model. */
export interface UpmadeChatRetry {
  provider: string;
  /** The model that failed. */
  model: string;
  /**
   * - `busy`: rate-limited or overloaded (429, 503, 529).
   * - `timeout`: didn't start answering in time.
   * - `network`: couldn't be reached.
   * - `server-error`: another 5xx.
   */
  reason: 'busy' | 'timeout' | 'network' | 'server-error';
  /** The provider's HTTP status, if it answered. */
  status?: number;
  /** The provider's own message, for logs. */
  message?: string;
  /** Set when the same model is tried again after this many milliseconds. */
  retryInMs?: number;
  /** Set when the next fallback model is tried instead. */
  nextModel?: string;
}

/** What the handler passes to a model for one step. */
export interface UpmadeChatModelStreamOptions {
  /** Aborted when the client goes away or stops the answer. */
  signal: AbortSignal;
  /** Called once per step with the tokens used, before the `finish` event, if the provider reports them. */
  onUsage?(usage: UpmadeChatUsage): void;
  /** Called for each retry and each move to a fallback model. */
  onRetry?(retry: UpmadeChatRetry): void;
}

/**
 * Answers one model step: turns an Upmade chat request into a provider request, and the provider's answer into
 * Upmade stream events ending with `finish`. `anthropic()`, `openai()` and `gemini()` make one; implement it yourself
 * to use another provider or SDK.
 *
 * Errors thrown before the first event are answered with their HTTP status (use `UpmadeChatError`); later ones go
 * into the stream as an `error` event.
 */
export interface UpmadeChatModel {
  /** e.g. `'anthropic'`. */
  readonly provider: string;
  /** The model tried first. */
  readonly model: string;
  stream(request: UpmadeChatRequest, options: UpmadeChatModelStreamOptions): AsyncIterable<UpmadeChatStreamEvent>;
}

/** Options of `anthropic()`, `openai()` and `gemini()`. */
export interface UpmadeChatModelOptions {
  /**
   * The API key. Without this option, the provider's environment variable is read, e.g. `ANTHROPIC_API_KEY`. When
   * the option is given but empty (e.g. `apiKey: process.env.MY_KEY` with `MY_KEY` unset), requests are answered with
   * 503: the environment variable is not used then, so that a key is never sent to a `baseURL` it wasn't meant for.
   */
  apiKey?: string;
  /**
   * Models tried in turn when the model before is busy (429, 503, 529, overloaded), or doesn't start answering
   * within 20 s. Model-bound data, like reasoning signatures, only goes back to the model that wrote it.
   */
  fallbackModels?: string[];
  /** The most tokens the model may write in one step. */
  maxTokens?: number;
  /**
   * Extra fields of the provider's request body, e.g. `{ thinking: { type: 'adaptive' } }` (Claude, which rejects
   * `temperature`, `top_p` and `top_k` on the API version `anthropic()` sends), `{ reasoning_effort: 'low' }` (OpenAI)
   * or `{ generationConfig: { temperature: 0.2 } }` (Gemini).
   */
  params?: Record<string, unknown>;
  /**
   * Another API endpoint, e.g. a gateway, a proxy or an OpenAI-compatible server. Image URLs from the client go to
   * such endpoints as text, not as images: a self-hosted server would download them from inside your network.
   */
  baseURL?: string;
  /** Extra request headers, e.g. a beta flag. */
  headers?: Record<string, string>;
  /** A `fetch` to call the provider with. Defaults to the global one, looked up at request time. */
  fetch?: typeof fetch;
}

/** Limits on what a client may send. */
export interface UpmadeChatLimits {
  /**
   * The largest body, in bytes. Default 10 MB: images and long conversations add up, and provider data (e.g. Gemini's
   * parts, Claude's content blocks) repeats each tool input once more. Also checked when a framework already parsed
   * the body, so its own limit must be at least this large.
   */
  maxBodyBytes?: number;
  /** The most messages in one request. Default 400. */
  maxMessages?: number;
  /** The most tools in one request. Default 100. */
  maxTools?: number;
  /**
   * Whether image parts may be URLs, which the provider then downloads. Default `true`. Turn it off for public
   * endpoints.
   */
  allowImageUrls?: boolean;
}

/** Timing of the streamed answer. */
export interface UpmadeChatStreamTiming {
  /**
   * How long to wait for the model's first event before answering 200 anyway, in milliseconds. Until then, errors
   * get a proper HTTP status (e.g. 429), which clients can react to. Keep it below your proxy's or host's limit for
   * the first byte (nginx: 60 s by default, Heroku: 30 s). Default 25 000.
   */
  commitAfterMs?: number;
  /**
   * While the model is quiet, an empty line is sent this often, so proxies don't close the connection. Clients
   * skip empty lines. Default 15 000; 0 turns it off.
   */
  heartbeatMs?: number;
}

/** Options of `createChatHandler()`. `C` is what you pass as the handler's context, e.g. `{ userId: string }`. */
export interface UpmadeChatHandlerOptions<C = undefined> {
  /** The model that answers: `anthropic(…)`, `openai(…)`, `gemini(…)`, or your own `UpmadeChatModel`. */
  model: UpmadeChatModel;
  /**
   * Your server's instructions for the model, added after the ones the app sends (`request.instructions`), e.g. what
   * your product does. To replace the app's instructions, return a changed request from `onRequest`.
   */
  instructions?: string;
  limits?: UpmadeChatLimits;
  stream?: UpmadeChatStreamTiming;
  /**
   * Whether users see the provider's own error messages instead of generic ones. They can contain account or quota
   * details, so this is off by default; `onError` gets them either way.
   */
  exposeProviderErrors?: boolean;
  /**
   * Called with each valid request before the model is, e.g. to check rate limits, budgets or the tools a client may
   * use. Throw an `UpmadeChatError` to refuse the request with its status and message. Return a request to use it
   * instead, e.g. with other instructions or fewer tools.
   */
  onRequest?(request: UpmadeChatRequest, context: C): void | UpmadeChatRequest | Promise<void | UpmadeChatRequest>;
  /**
   * Called once per model step with the tokens it used, e.g. to keep a budget. Refused, blocked and stopped steps
   * report what the provider counted until then. Not every provider reports usage (some OpenAI-compatible servers
   * don't), and a step stopped before the provider's first count reports none: for a strict budget, reserve an
   * estimate in `onRequest` and settle it here.
   */
  onUsage?(usage: UpmadeChatUsage, context: C): void | Promise<void>;
  /** Called when a provider call is tried again or a fallback model takes over, e.g. to log it. */
  onRetry?(retry: UpmadeChatRetry, context: C): void;
  /**
   * Called with errors that end a request after it reached the model: provider errors, broken answers and
   * unexpected errors (also those thrown by your hooks). Not called for refusals from `onRequest`, invalid requests
   * or clients that went away.
   */
  onError?(error: unknown, context: C): void;
}

/** Options of `handler.node()`. */
export interface UpmadeNodeOptions {
  /** The request body, when your framework has read it and it isn't on `req.body` (e.g. Fastify's `request.body`). */
  body?: unknown;
}

/** The parts of a Node request (`http.IncomingMessage`, Express, Nest) that `handler.node()` uses. */
export interface UpmadeNodeRequest {
  headers: Record<string, string | string[] | undefined>;
  /** The parsed body, when a body parser already read it (e.g. `express.json()`, Nest). */
  body?: unknown;
  /** Whether the raw body was read; tells Express 4's empty placeholder body (`{}`) from a parsed one. */
  readonly readableDidRead?: boolean;
  /** The raw body, read when there is no parsed one. */
  [Symbol.asyncIterator]?(): AsyncIterator<unknown>;
}

/** The parts of a Node response (`http.ServerResponse`, Express, Nest) that `handler.node()` uses. */
export interface UpmadeNodeResponse {
  statusCode: number;
  readonly headersSent: boolean;
  readonly writableEnded?: boolean;
  readonly writableFinished?: boolean;
  readonly destroyed?: boolean;
  setHeader(name: string, value: string | number | readonly string[]): unknown;
  flushHeaders?(): void;
  write(chunk: Uint8Array): boolean;
  end(): unknown;
  on(event: 'close' | 'drain' | 'error', listener: (...args: unknown[]) => void): unknown;
  removeListener?(event: 'close' | 'drain' | 'error', listener: (...args: unknown[]) => void): unknown;
}

/** The context argument: optional when `C` allows `undefined`, required otherwise. */
export type UpmadeChatContextArgs<C> = undefined extends C ? [context?: C] : [context: C];

/** The context and options arguments of `handler.node()`. */
export type UpmadeNodeArgs<C> = undefined extends C
  ? [context?: C, options?: UpmadeNodeOptions]
  : [context: C, options?: UpmadeNodeOptions];

/**
 * Answers Upmade chat requests. Call it with a Web `Request` (Next.js, Hono, Bun, Deno, Workers) or use `.node()`
 * with Node's request and response (Express, Nest, Fastify, `node:http`).
 */
export interface UpmadeChatHandler<C = undefined> {
  (request: Request, ...context: UpmadeChatContextArgs<C>): Promise<Response>;
  /** Answers on a Node response, streaming with backpressure. Never rejects: failures are answered with a status. */
  node(req: UpmadeNodeRequest, res: UpmadeNodeResponse, ...args: UpmadeNodeArgs<C>): Promise<void>;
}
