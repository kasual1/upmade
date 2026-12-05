/** Marks errors of this package. A brand instead of `instanceof`, because an app can load two copies (ESM and CJS). */
const BRAND = Symbol.for('upmade.chatError');

export interface UpmadeChatErrorOptions {
  /** Seconds after which the caller may try again. Sent as `Retry-After` and as `error.retryAfter` in the body. */
  retryAfter?: number;
  /** The error this one stands for, for your logs. */
  cause?: unknown;
  /**
   * Details for your logs, e.g. the provider's own error message. Users only see them with the handler's
   * `exposeProviderErrors` option, because they can contain account or quota details.
   */
  detail?: string;
}

/**
 * An error with the HTTP status and the message the chat endpoint answers with, e.g. thrown from `onRequest` to
 * refuse a request: `throw new UpmadeChatError('Sign in to chat.', 401)`. The message is shown to the user.
 *
 * Errors of other types are passed to `onError` and answered with 500 ("The server could not handle the request.")
 * when thrown from `onRequest`, or with 502 ("The model failed to answer.") when thrown by the model.
 */
export class UpmadeChatError extends Error {
  /** The HTTP status, e.g. `429`. Once the answer has started streaming, the error goes into the stream instead. */
  readonly status: number;
  readonly retryAfter?: number;
  readonly detail?: string;

  constructor(message: string, status = 500, options: UpmadeChatErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'UpmadeChatError';
    this.status = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
    if (options.retryAfter !== undefined && Number.isFinite(options.retryAfter) && options.retryAfter >= 0) {
      this.retryAfter = Math.ceil(options.retryAfter);
    }
    if (options.detail) {
      this.detail = options.detail;
    }
    Object.defineProperty(this, BRAND, { value: true });
  }
}

/** Whether `error` is an `UpmadeChatError`, also one from another copy of this package. */
export function isUpmadeChatError(error: unknown): error is UpmadeChatError {
  return typeof error === 'object' && error !== null && (error as Record<symbol, unknown>)[BRAND] === true;
}

/** What a user sees when a provider fails: no account or quota details. */
export const MODEL_UNAVAILABLE = 'The model is not available right now. Try again later.';
/** What a user sees when every model is busy or rate-limited. */
export const MODEL_BUSY = 'The model is busy right now. Try again in a moment.';
/** What a user sees for errors that aren't `UpmadeChatError`s. */
export const MODEL_FAILED = 'The model failed to answer.';
/** What a user sees when the provider's stream ends early or garbled. */
export const ANSWER_BROKE_OFF = 'The answer broke off. Try again.';

/**
 * An error answer as `createHttpTransport()` reads it: `{ error: { message } }`. `retryAfter` is also in the body,
 * because browsers only let pages read the `Retry-After` header when the server exposes it.
 */
export function errorResponse(message: string, status: number, retryAfter?: number): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (retryAfter !== undefined) {
    headers['Retry-After'] = String(retryAfter);
  }
  const error = retryAfter !== undefined ? { message, retryAfter } : { message };
  return new Response(JSON.stringify({ error }), { status, headers });
}
