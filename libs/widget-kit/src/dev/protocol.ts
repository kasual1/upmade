/** What the dev server and its page tell each other. */

/** Where the page finds what. */
export const DEV_PATHS = {
  /** `DevState` as server-sent events, now and after every change. */
  events: '/events',
  /** `DevContent` of the widget in `?widget=`. */
  content: '/content',
  /** The file `?name=` out of the `resources` of `?widget=`. */
  resource: '/resource',
  /** The bundled `widget.dev.ts`. */
  options: '/options.js',
  /** Turns a `DevError` into a `DevSource`. */
  errors: '/errors',
  /** Opens `?file=` in the author's editor. */
  editor: '/__open-in-editor',
} as const;

/** The address that a widget's code has in stack traces and in the browser's tools. */
export const getScriptUrl = (widget: string, resource?: string): string =>
  `upmade-widget://${widget}/${resource === undefined ? 'content' : `resources/${resource}`}.js`;

export interface DevWidget {
  id: string;
  /** Changes with the definition, the code and the resources. */
  revision: number;
  /** The definition without the functions that load its code. */
  manifest: Record<string, unknown>;
  /** The names of its resources. */
  resources: string[];
  /** Data of older versions by version, from `samples/v1.json` and so on. */
  samples: Record<string, object>;
  /** What doesn't work on a board, and what should be looked at. */
  problems: string[];
  warnings: string[];
}

export interface DevState {
  root: string;
  /** The name of the package. */
  name: string;
  /** As they were when they worked last. */
  widgets: DevWidget[];
  /** Why the newest code can't run. */
  problems: string[];
  /** Changes with `widget.dev.ts`. 0 without such a file. */
  options: number;
}

export interface DevContent {
  script: string;
  css: string;
}

/** An error that nothing in the widget's code caught. */
export interface DevError {
  widget: string;
  message: string;
  stack: string;
}

/** Where the error happened in the author's files. */
export interface DevSource {
  /** The stack trace, one function per line, with positions in the original files. */
  lines: { text: string; file?: string }[];
}
