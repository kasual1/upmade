import { MODEL_BUSY, MODEL_UNAVAILABLE, UpmadeChatError, type UpmadeChatErrorOptions } from '../../errors';
import type { UpmadeChatRetry } from '../../types';

/** Provider calls per model before moving on to the next fallback model (or giving up). */
export const ATTEMPTS = 2;

/** How long a model may take to start answering. Overloaded models sometimes hang instead of answering 503. */
export const HEADERS_TIMEOUT_MS = 20_000;

/** The wait before trying a busy model again, when the provider names none. */
export const RETRY_WAIT_MS = 1500;

/** The longest wait before trying a model again. */
const MAX_RETRY_WAIT_MS = 10_000;

/** Statuses that mean the model is busy: rate-limited (429), overloaded (503; Anthropic: 529). */
const BUSY_STATUSES = new Set([429, 503, 529]);

/** An error of a provider call, with what the model loop needs to decide on the next model. */
export class ProviderError extends UpmadeChatError {
  /** Why the model failed, when the next fallback model may do better. */
  readonly busy?: 'busy' | 'timeout';
  /** The provider's HTTP status, if it answered. */
  readonly providerStatus?: number;

  constructor(
    message: string,
    status: number,
    options: UpmadeChatErrorOptions & { busy?: 'busy' | 'timeout'; providerStatus?: number } = {},
  ) {
    super(message, status, options);
    this.name = 'UpmadeChatError';
    this.busy = options.busy;
    this.providerStatus = options.providerStatus;
  }
}

export interface PostOptions {
  provider: string;
  /** The provider's name in messages, e.g. `'Gemini'`. */
  displayName: string;
  model: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
  signal: AbortSignal;
  fetch: typeof fetch;
  /** The most calls to make, retries included. Default `ATTEMPTS`. */
  attempts?: number;
  onRetry?(retry: UpmadeChatRetry): void;
}

/**
 * Posts JSON to a provider and returns its answer once it starts. Rate limits, server and connection errors are
 * tried once more; a busy model, or one that doesn't start answering in time, throws a `ProviderError` with `busy`
 * set, so that the model loop can move on to the next fallback model. Other failures are 502: a bad key or a bad
 * request is the server's problem, not the client's.
 */
export async function post(options: PostOptions): Promise<Response> {
  const { provider, displayName, model, signal } = options;
  // Called unbound: browsers and Workers throw "Illegal invocation" when fetch gets another `this`.
  const fetchFn = options.fetch;
  const attempts = options.attempts ?? ATTEMPTS;
  // A plain object, so that tests and custom fetches can read it.
  const headers = mergeHeaders({ 'content-type': 'application/json' }, options.headers);
  // Once, before the tries, and not as a network error to retry. Requests are checked for depth when they arrive,
  // so this fails for the server's own data, e.g. a BigInt in `params` or a request `onRequest` returned.
  let body: string;
  try {
    body = JSON.stringify(options.body);
  } catch (cause) {
    throw new Error(`Could not write the request for ${displayName}: ${errorText(cause)}`, { cause });
  }
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), HEADERS_TIMEOUT_MS);
    try {
      response = await fetchFn(options.url, {
        method: 'POST',
        signal: AbortSignal.any([signal, timeout.signal]),
        headers,
        body,
      });
    } catch (error) {
      if (signal.aborted) {
        throw error;
      }
      if (timeout.signal.aborted) {
        throw new ProviderError(MODEL_BUSY, 503, {
          busy: 'timeout',
          detail: `${displayName} (${model}) did not start answering within ${HEADERS_TIMEOUT_MS / 1000} s.`,
        });
      }
      if (attempt < attempts) {
        const retryInMs = 500 * 2 ** attempt;
        options.onRetry?.({ provider, model, reason: 'network', message: errorText(error), retryInMs });
        await wait(retryInMs, signal);
        continue;
      }
      throw new ProviderError(MODEL_UNAVAILABLE, 502, { detail: `Could not reach ${displayName}.`, cause: error });
    } finally {
      clearTimeout(timer);
    }
    if (response.ok) {
      return response;
    }

    const failure = await readFailure(response);
    const busy = BUSY_STATUSES.has(response.status);
    const retryable =
      (busy || response.status >= 500) && response.headers.get('x-should-retry') !== 'false' && !failure.perDay;
    const retryAfterMs = retryAfterOf(response) ?? failure.retryDelayMs;
    if (retryable && attempt < attempts) {
      const retryInMs = Math.min(retryAfterMs || RETRY_WAIT_MS, MAX_RETRY_WAIT_MS);
      options.onRetry?.({
        provider,
        model,
        reason: busy ? 'busy' : 'server-error',
        status: response.status,
        message: failure.message,
        retryInMs,
      });
      await wait(retryInMs, signal);
      continue;
    }
    const detail = `${displayName} (${model}) answered ${response.status}: ${failure.message}`;
    if (busy) {
      throw new ProviderError(MODEL_BUSY, response.status === 429 ? 429 : 503, {
        busy: 'busy',
        providerStatus: response.status,
        retryAfter: retryAfterMs !== undefined ? retryAfterMs / 1000 : undefined,
        detail,
      });
    }
    throw new ProviderError(MODEL_UNAVAILABLE, 502, { providerStatus: response.status, detail });
  }
}

/**
 * Joins header objects into one plain object with lower-case names, later ones winning. Names are case-insensitive:
 * a user's `Authorization` must replace the adapter's `authorization`, not go next to it (fetch would join both).
 */
export function mergeHeaders(...sources: (Record<string, string> | undefined)[]): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const source of sources) {
    for (const [name, value] of Object.entries(source ?? {})) {
      merged[name.toLowerCase()] = value;
    }
  }
  return merged;
}

interface Failure {
  message: string;
  /** Google's `RetryInfo.retryDelay`. */
  retryDelayMs?: number;
  /** Google's daily quota is used up: trying again today is pointless. */
  perDay: boolean;
}

/** Reads a provider's error answer: `{ error: { message } }` (Gemini wraps it in an array) and Google's details. */
async function readFailure(response: Response): Promise<Failure> {
  const text = await response.text().catch(() => '');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  const error = (Array.isArray(json) ? json[0] : json) as
    { error?: { message?: unknown; details?: unknown } | string; message?: unknown } | undefined;
  const body = typeof error?.error === 'object' ? error.error : undefined;
  const message =
    (typeof body?.message === 'string' && body.message) ||
    (typeof error?.error === 'string' && error.error) ||
    (typeof error?.message === 'string' && error.message) ||
    response.statusText ||
    'The request failed.';
  let retryDelayMs: number | undefined;
  let perDay = false;
  for (const detail of Array.isArray(body?.details) ? body.details : []) {
    const type = String(detail?.['@type'] ?? '');
    if (type.endsWith('RetryInfo') && typeof detail.retryDelay === 'string') {
      const seconds = Number.parseFloat(detail.retryDelay);
      retryDelayMs = Number.isFinite(seconds) ? seconds * 1000 : undefined;
    }
    if (type.endsWith('QuotaFailure') && Array.isArray(detail.violations)) {
      perDay ||= detail.violations.some((violation: { quotaId?: unknown }) =>
        /PerDay/i.test(String(violation?.quotaId ?? '')),
      );
    }
  }
  return { message, retryDelayMs, perDay };
}

/** `Retry-After` in seconds (or as a date), in milliseconds. */
function retryAfterOf(response: Response): number | undefined {
  const header = response.headers.get('retry-after');
  if (!header) {
    return undefined;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Waits, or rejects as soon as the signal aborts. */
export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', abort, { once: true });
    function done() {
      signal.removeEventListener('abort', abort);
      resolve();
    }
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
  });
}
