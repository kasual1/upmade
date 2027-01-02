/*
 * The messages between a widget and the board. Copied from @upmade/widget's `protocol.ts` and `types.ts`, which
 * @upmade/core must not import; libs/widget/compat/widget.compat.ts checks that both still match.
 *
 * Every message is JSON-RPC 2.0 as a string, or `[string, ...files]`. A file anywhere in params or result is
 * replaced by `{ "$blob": index }`. Names follow MCP Apps where the meaning is the same.
 */

/** What a widget knows about its surroundings. */
export interface UpmadeWidgetContext {
  /** `tokens` are CSS values. They are also set as CSS variables: `colorBackground` as `--upmade-color-background`. */
  theme: { name: string; isDark: boolean; tokens: Record<string, string> };
  /** e.g. `de-AT`. */
  locale: string;
  /** The name of this widget on the board. */
  name: string;
  /** Updates are refused while this is `true`. */
  readOnly: boolean;
  /** Whether the person has selected the widget and can use it. */
  active: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** In CSS pixels. */
  size: { width: number; height: number };
}

/** Why an update or a request failed. */
export type UpmadeWidgetErrorCode = 'invalid' | 'gone' | 'too-large' | 'read-only' | 'not-found' | 'not-allowed' | 'failed';

/** What a rejected promise of the client carries. */
export interface UpmadeWidgetErrorData {
  code: UpmadeWidgetErrorCode;
  message: string;
  /** Where the data is wrong, as a JSON Pointer such as `/items/a/text`. */
  path?: string;
}

/** Who changed the data. `rejected`: an own update was refused and rolled back. */
export type UpmadeWidgetChangeOrigin = 'self' | 'user' | 'agent' | 'remote' | 'history' | 'rejected';

/** The version of the widget format, stamped on every definition. */
export const UPMADE_WIDGET_API_VERSION = 1;
/** The version of the messages between a widget and the board. */
export const UPMADE_WIDGET_PROTOCOL_VERSION = 1;
/** `definition[Symbol.for(UPMADE_WIDGET_BRAND)]` is `true` on every definition, whichever copy of the package made it. */
export const UPMADE_WIDGET_BRAND = 'upmade.widget';
/** `globalThis[Symbol.for(UPMADE_WIDGET_PORT)]` holds the widget's port until the client takes it. */
export const UPMADE_WIDGET_PORT = 'upmade.widget.port';
/** The `type` of the one window message that brings the board its port. */
export const UPMADE_WIDGET_PORT_MESSAGE = 'upmade-widget-port';
/** The JSON-RPC code of all errors that carry `UpmadeWidgetErrorData`. */
export const UPMADE_WIDGET_ERROR = -32000;

/** Lengths are characters of JSON, times are milliseconds. */
export const UPMADE_WIDGET_LIMITS = {
  /** One message. The answer to `upmade/data/convert` may be as long as `data`. */
  message: 2_000_000,
  /** The patches of one update or action. */
  patches: 1_000_000,
  /** The whole data of a widget. */
  data: 8_000_000,
  /** One file in bytes. */
  file: 32_000_000,
  messagesPerSecond: 2_000,
  summary: 300,
  /** An action's result for an agent. */
  actionResult: 50_000,
  actionTime: 30_000,
  actionTimeMax: 300_000,
  exportTime: 120_000,
  /** How long actions and exports wait for `upmade/ready`. */
  readyTime: 30_000,
  /** The client sends its updates at most this often. */
  updateInterval: 50,
} as const;

/** JSON that changes data. Several are applied in order and never joined, because joining loses `null`s. */
export type UpmadeWidgetJsonPatch = Record<string, unknown>;

/** Requests from the widget to the board. */
export interface UpmadeWidgetRequests {
  'ui/initialize': {
    params: { protocolVersion: number; sdkVersion: string };
    result: {
      protocolVersion: number;
      widget: { id: string; objectId: string };
      /** Already converted to the definition's data version. */
      data: Record<string, unknown>;
      context: UpmadeWidgetContext;
      /** The names of the services the app provides. */
      services: string[];
    };
  };
  'upmade/data/update': {
    params: { patches: UpmadeWidgetJsonPatch[]; group?: string; history?: boolean };
    /** The exact difference between the data last reported to this page and the data now. */
    result: { patch: UpmadeWidgetJsonPatch };
  };
  'upmade/assets/put': { params: { blob: Blob }; result: { id: string } };
  'upmade/assets/get': { params: { id: string }; result: { blob: Blob } };
  'upmade/resources/get': { params: { name: string }; result: { blob: Blob } };
  'ui/download-file': { params: { blob: Blob; name: string }; result: Record<string, never> };
  'upmade/services/call': { params: { name: string; input?: unknown }; result: { output?: unknown } };
}

/** Input the board can't see, because browsers don't pass on events of an iframe. Sent by the start script. */
export type UpmadeWidgetInput =
  | { type: 'leave' | 'undo' | 'redo' }
  /** `x` and `y` in the widget's CSS pixels; `deltaY` from the wheel event. */
  | { type: 'zoom'; x: number; y: number; deltaY: number }
  | { type: 'pan'; deltaX: number; deltaY: number }
  | { type: 'menu'; x: number; y: number }
  /** A drag at an element marked `data-upmade-drag`. Screen coordinates, because the widget moves with the pointer. */
  | { type: 'move'; phase: 'start' | 'move' | 'end'; screenX: number; screenY: number };

/** Notifications from the widget to the board. */
export interface UpmadeWidgetNotifications {
  /** From the start script, which answers whether its page is still there. `check` comes from the question. */
  'upmade/loaded': { check: string };
  'ui/notifications/initialized': Record<string, never>;
  'upmade/ready': Record<string, never>;
  'upmade/history': { action: 'undo' | 'redo' };
  'upmade/summary': { text: string };
  'upmade/input': UpmadeWidgetInput;
  'notifications/cancelled': { requestId: number };
}

/** Requests from the board to the widget. */
export interface UpmadeWidgetHostRequests {
  'upmade/data/convert': {
    /** Runs the migrations `version + 1` to `targetVersion`. */
    params: { data: Record<string, unknown>; version: number; targetVersion: number };
    result: { data: Record<string, unknown> };
  };
  'tools/call': {
    params: { name: string; arguments: unknown; caller: 'agent' | 'app' };
    /** `message` says why it failed. The board writes `patches` in one step before it reports success. */
    result: { structuredContent?: unknown; patches: UpmadeWidgetJsonPatch[]; isError?: boolean; message?: string };
  };
  'upmade/exports/run': { params: { id: string }; result: { blob: Blob } };
}

/** Notifications from the board to the widget. */
export interface UpmadeWidgetHostNotifications {
  'upmade/data/changed': {
    patch: UpmadeWidgetJsonPatch;
    origin: Exclude<UpmadeWidgetChangeOrigin, 'self' | 'rejected'>;
  };
  'ui/notifications/host-context-changed': Partial<UpmadeWidgetContext>;
  'notifications/cancelled': { requestId: number };
}

/** A message after its files are back in place. */
export type UpmadeWidgetMessage =
  | { jsonrpc: '2.0'; id: number; method: string; params?: unknown }
  | { jsonrpc: '2.0'; method: string; params?: unknown }
  | { jsonrpc: '2.0'; id: number; result: unknown }
  | { jsonrpc: '2.0'; id: number; error: { code: number; message: string; data?: UpmadeWidgetErrorData } };
