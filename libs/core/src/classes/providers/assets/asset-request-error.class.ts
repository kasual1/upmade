/**
 * Thrown by remote asset providers when the remote answers with an HTTP
 * error status. The status tells the asset resolver whether trying again
 * can help (see {@link getAssetRequestRetryPolicy}).
 *
 * Custom upload transports (e.g. `HttpAssetProvider`'s `upload` option)
 * should throw it too, so their failures are classified the same way.
 */
export class AssetRequestError extends Error {
  /** HTTP status code of the failed response. */
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AssetRequestError';
    this.status = status;
  }
}

/**
 * How the asset resolver handles a failed upload:
 *  - `'retry'`: try again with exponential backoff (network errors, 408,
 *    425, 429 and 5xx).
 *  - `'later'`: stop for this page load, but keep the upload pending so a
 *    later page load tries again (e.g. 401 once the session has ended, 403,
 *    404, 409).
 *  - `'never'`: the request itself can't succeed (400, 410, 413, 415, 422);
 *    the asset stays local-only.
 */
export type AssetRequestRetryPolicy = 'retry' | 'later' | 'never';

const NEVER_STATUSES = new Set([400, 410, 413, 415, 422]);
const RETRY_STATUSES = new Set([408, 425, 429]);

/**
 * Classifies a failed remote request by the HTTP status it carries (an
 * {@link AssetRequestError} or any error with a numeric `status`). Errors
 * without a status (network failures, CORS rejections), or with status 0
 * (how XHR and opaque responses report those), are retried.
 */
export function getAssetRequestRetryPolicy(error: unknown): AssetRequestRetryPolicy {
  // Duck-typed rather than `instanceof`, which fails when the host app
  // bundles its own copy of the library.
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status !== 'number' || !(status >= 100)) return 'retry';
  if (status >= 500 || RETRY_STATUSES.has(status)) return 'retry';
  if (NEVER_STATUSES.has(status)) return 'never';
  return 'later';
}
