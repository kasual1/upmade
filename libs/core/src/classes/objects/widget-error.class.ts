import type { UpmadeWidgetErrorCode, UpmadeWidgetErrorData } from '../../interfaces/widget-protocol.interface';

/** Why something the app asked of a widget failed. Has the same fields as the errors in the widget's own code. */
export class UpmadeWidgetError extends Error implements UpmadeWidgetErrorData {
  readonly name = 'UpmadeWidgetError';
  readonly code: UpmadeWidgetErrorCode;
  /** Where the data is wrong, as a JSON Pointer such as `/items/a/text`. */
  readonly path?: string;

  constructor({ code, message, path }: UpmadeWidgetErrorData) {
    super(message);
    this.code = code;
    this.path = path;
  }
}
