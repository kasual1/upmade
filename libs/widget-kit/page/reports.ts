/** What the script inside the widget tells this page. Sent as a window message, which the board ignores. */

export const REPORT_MESSAGE = 'upmade-widget-dev';
/** The window message that sets `readOnly` in the widget's context. */
export const READ_ONLY_MESSAGE = 'upmade-widget-dev-read-only';

/** What browsers refuse to a widget without an error, and the directives of its content security policy. */
export type Refusal = 'dialog' | 'form' | 'link' | 'window' | (string & {});

export type Report =
  | { kind: 'console'; level: 'debug' | 'error' | 'info' | 'log' | 'warn'; text: string }
  /** An error that nothing caught. */
  | { kind: 'error'; message: string; stack: string }
  /** A message between the widget and the board, as JSON, with the number of files that came with it. */
  | { kind: 'message'; direction: 'received' | 'sent'; text: string; files: number }
  /** `detail` is what the widget wanted, such as an address. */
  | { kind: 'refused'; refusal: Refusal; detail: string };
