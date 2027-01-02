import type { UpmadeWidgetErrorCode, UpmadeWidgetErrorData } from '../types';

/** What the client's promises reject with. */
export class UpmadeWidgetError extends Error implements UpmadeWidgetErrorData {
  override readonly name = 'UpmadeWidgetError';
  readonly code: UpmadeWidgetErrorCode;
  readonly path?: string;

  constructor({ code, message, path }: UpmadeWidgetErrorData) {
    super(message);
    this.code = code;
    if (path !== undefined) {
      this.path = path;
    }
  }
}

/** The code, message and path of anything that was thrown. */
export function toErrorData(error: unknown): UpmadeWidgetErrorData {
  if (error instanceof UpmadeWidgetError) {
    return { code: error.code, message: error.message, path: error.path };
  }
  return { code: 'failed', message: error instanceof Error && error.message ? error.message : String(error) };
}
