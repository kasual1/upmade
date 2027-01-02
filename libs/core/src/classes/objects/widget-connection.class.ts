import { JsonHelper } from '../../helpers/json.helper';
import {
  UPMADE_WIDGET_ERROR,
  UPMADE_WIDGET_LIMITS,
  type UpmadeWidgetErrorData,
  type UpmadeWidgetHostNotifications,
  type UpmadeWidgetHostRequests,
  type UpmadeWidgetMessage,
  type UpmadeWidgetNotifications,
  type UpmadeWidgetRequests,
} from '../../interfaces/widget-protocol.interface';
import { UpmadeWidgetError } from './widget-error.class';

type Result<Method extends keyof UpmadeWidgetRequests> = UpmadeWidgetRequests[Method]['result'];

/** What the board does with the messages of a widget. */
export interface UpmadeWidgetConnectionHandlers {
  /** A request whose handler returns no promise is answered at once, before anything it changed can be reported. */
  requests: {
    [Method in keyof UpmadeWidgetRequests]: (params: Partial<UpmadeWidgetRequests[Method]['params']>, signal: AbortSignal) => Result<Method> | Promise<Result<Method>>;
  };
  notifications: {
    [Method in Exclude<keyof UpmadeWidgetNotifications, 'notifications/cancelled'>]: (params: Partial<UpmadeWidgetNotifications[Method]>) => void;
  };
  /** The widget sent something that no widget may send. The connection is closed already. */
  violated: (reason: string) => void;
}

interface OpenRequest {
  resolve: (result: unknown) => void;
  reject: (error: unknown) => void;
}

/** Requests whose results can contain files. Others are written faster without looking for them. */
const METHODS_WITH_FILES = new Set(['upmade/assets/get', 'upmade/resources/get', 'upmade/services/call']);

/** What a message needs besides the converted data in it. */
const MESSAGE_OVERHEAD = 1_000;

/** Longest error message of a widget that is passed on. */
const MAX_ERROR_LENGTH = 2_000;

/** Files next to the text of one message. */
const MAX_FILES = 1_000;

/** Characters that may wait to be read, for a widget that sends faster than the board can work. */
const MAX_WAITING = 64_000_000;

/** How long the messages of a widget may keep the page busy, in milliseconds, before the rest of it gets its turn. */
const MAX_WORK = 100;

const isBlob = (value: unknown): value is Blob => value instanceof Blob;

/**
 * The board's end of the port to a widget: JSON-RPC 2.0 as text, with files next to it. Everything that arrives is
 * measured before it is read. A widget that sends too much, too often or anything else is disconnected. Reading takes
 * at most half of the page's time, so a widget with much to do slows down itself and not the board.
 */
export class UpmadeWidgetConnection {
  private _nextId = 1;
  private _isClosed = false;
  private readonly _open = new Map<number, OpenRequest>();
  private readonly _running = new Map<number, AbortController>();
  /** Converted data is the one answer that may be as long as the data itself. */
  private _openConversions = 0;
  private _secondStart = 0;
  private _messagesInSecond = 0;
  private readonly _waiting: { json: string; files: Blob[] }[] = [];
  private _waitingLength = 0;
  private _pause: ReturnType<typeof setTimeout> | undefined;
  /** When the page has had as much time for itself as the messages until now have taken. */
  private _evenAt = 0;

  constructor(
    private readonly _port: MessagePort,
    private readonly _handlers: UpmadeWidgetConnectionHandlers,
  ) {
    _port.onmessage = event => this.receive(event.data);
  }

  notify<Method extends keyof UpmadeWidgetHostNotifications>(method: Method, params: UpmadeWidgetHostNotifications[Method]): void {
    this.post({ jsonrpc: '2.0', method, params });
  }

  /** Rejects when the widget answers with an error, when `signal` aborts, and when the connection ends. */
  async request<Method extends keyof UpmadeWidgetHostRequests>(
    method: Method,
    params: UpmadeWidgetHostRequests[Method]['params'],
    signal?: AbortSignal,
  ): Promise<Partial<UpmadeWidgetHostRequests[Method]['result']>> {
    signal?.throwIfAborted();
    if (this._isClosed) {
      throw new UpmadeWidgetError({ code: 'gone', message: 'The widget is not running.' });
    }
    const id = this._nextId++;
    const isConversion = method === 'upmade/data/convert';
    this._openConversions += isConversion ? 1 : 0;
    let cancel: (() => void) | undefined;
    try {
      const result = await new Promise<unknown>((resolve, reject) => {
        this._open.set(id, { resolve, reject });
        this.post({ jsonrpc: '2.0', id, method, params });
        cancel = () => {
          this.notify('notifications/cancelled', { requestId: id });
          reject(signal!.reason);
        };
        signal?.addEventListener('abort', cancel, { once: true });
      });
      return JsonHelper.isObject(result) ? (result as Partial<UpmadeWidgetHostRequests[Method]['result']>) : {};
    } finally {
      signal?.removeEventListener('abort', cancel!);
      this._open.delete(id);
      this._openConversions -= isConversion ? 1 : 0;
    }
  }

  /** Ends the connection. Open requests are rejected, and what runs for the widget is told to stop. */
  close(reason: string): void {
    if (this._isClosed) {
      return;
    }
    this._isClosed = true;
    this._port.onmessage = null;
    this._port.close();
    clearTimeout(this._pause);
    this._waiting.length = 0;
    for (const { reject } of this._open.values()) {
      reject(new UpmadeWidgetError({ code: 'gone', message: reason }));
    }
    for (const controller of this._running.values()) {
      controller.abort();
    }
    this._running.clear();
  }

  private post(message: UpmadeWidgetMessage, mayHaveFiles = false): void {
    if (this._isClosed) {
      return;
    }
    const files: Blob[] = [];
    const json = JSON.stringify(message, mayHaveFiles ? (_key, value) => (isBlob(value) ? { $blob: files.push(value) - 1 } : value) : undefined);
    this._port.postMessage(files.length > 0 ? [json, ...files] : json);
  }

  private receive(data: unknown): void {
    const parts: unknown[] = Array.isArray(data) ? data : [data];
    const reason = this.findViolation(parts);
    if (reason) {
      this.close(`The widget ${reason}.`);
      this._handlers.violated(reason);
      return;
    }
    const [json, ...files] = parts as [string, ...Blob[]];
    this._waiting.push({ json, files });
    this._waitingLength += json.length;
    if (this._pause === undefined) {
      this.readWaiting();
    }
  }

  private readWaiting(): void {
    this._pause = undefined;
    while (this._waiting.length > 0) {
      const start = performance.now();
      if (this._evenAt - start > MAX_WORK) {
        this._pause = setTimeout(() => this.readWaiting(), this._evenAt - start);
        return;
      }
      const { json, files } = this._waiting.shift()!;
      this._waitingLength -= json.length;
      this.read(json, files);
      this._evenAt = Math.max(this._evenAt, start) + 2 * (performance.now() - start);
    }
  }

  private read(json: string, files: Blob[]): void {
    const message = parse(json, files);
    if (!message) {
      return;
    }
    if (typeof message.method !== 'string') {
      this.settle(message);
      return;
    }
    const params = JsonHelper.isObject(message.params) ? message.params : {};
    if (typeof message.id === 'number') {
      this.answer(message.id, message.method, params);
    } else if (message.method === 'notifications/cancelled') {
      this._running.get(params.requestId as number)?.abort();
    } else if (Object.hasOwn(this._handlers.notifications, message.method)) {
      this._handlers.notifications[message.method as keyof UpmadeWidgetConnectionHandlers['notifications']](params as never);
    }
  }

  private findViolation(parts: unknown[]): string | undefined {
    const now = performance.now();
    if (now - this._secondStart >= 1000) {
      this._secondStart = now;
      this._messagesInSecond = 0;
    }
    if (++this._messagesInSecond > UPMADE_WIDGET_LIMITS.messagesPerSecond) {
      return `sent more than ${UPMADE_WIDGET_LIMITS.messagesPerSecond} messages in a second`;
    }
    if (parts.length > MAX_FILES + 1) {
      return `sent a message with more than ${MAX_FILES} files`;
    }
    const [json, ...files] = parts;
    if (typeof json !== 'string' || !files.every(isBlob)) {
      return 'sent a message that is not text with files';
    }
    const maxLength = this._openConversions > 0 ? UPMADE_WIDGET_LIMITS.data + MESSAGE_OVERHEAD : UPMADE_WIDGET_LIMITS.message;
    if (json.length > maxLength) {
      return `sent a message of ${json.length} characters. It can have at most ${maxLength}`;
    }
    if (this._waitingLength + json.length > MAX_WAITING) {
      return 'sent more than the board can read';
    }
    const largest = Math.max(0, ...files.map(file => file.size));
    return largest > UPMADE_WIDGET_LIMITS.file ? `sent a file of ${largest} bytes. It can have at most ${UPMADE_WIDGET_LIMITS.file}` : undefined;
  }

  private settle({ id, error, result }: Record<string, unknown>): void {
    const request = this._open.get(id as number);
    if (JsonHelper.isObject(error)) {
      const message = typeof error.message === 'string' ? error.message : 'The widget could not answer.';
      request?.reject(new UpmadeWidgetError({ code: 'failed', message: message.slice(0, MAX_ERROR_LENGTH) }));
    } else {
      request?.resolve(result);
    }
  }

  private answer(id: number, method: string, params: Record<string, unknown>): void {
    const controller = new AbortController();
    const { signal } = controller;
    const finish = (answer: { result: unknown } | { error: UpmadeWidgetErrorData }): void => {
      this._running.delete(id);
      if (signal.aborted) {
        return;
      }
      if ('error' in answer) {
        this.post({ jsonrpc: '2.0', id, error: { code: UPMADE_WIDGET_ERROR, message: answer.error.message, data: answer.error } });
      } else {
        this.post({ jsonrpc: '2.0', id, result: answer.result }, METHODS_WITH_FILES.has(method));
      }
    };
    const fail = (error: unknown): void => finish({ error: toErrorData(error) });

    this._running.set(id, controller);
    try {
      if (!Object.hasOwn(this._handlers.requests, method)) {
        throw new UpmadeWidgetError({ code: 'not-found', message: `Unknown request "${method}".` });
      }
      const result: unknown = this._handlers.requests[method as keyof UpmadeWidgetRequests](params as never, signal);
      if (result instanceof Promise) {
        result.then(value => finish({ result: value })).catch(fail);
      } else {
        finish({ result });
      }
    } catch (error) {
      fail(error);
    }
  }
}

/** The message with its files back in place, or `undefined` if it isn't one. */
function parse(json: string, files: Blob[]): Record<string, unknown> | undefined {
  const withFiles = (_key: string, value: unknown): unknown => (JsonHelper.isObject(value) && typeof value.$blob === 'number' ? files[value.$blob] : value);
  try {
    const message: unknown = JSON.parse(json, files.length > 0 ? withFiles : undefined);
    return JsonHelper.isObject(message) ? message : undefined;
  } catch {
    return undefined;
  }
}

function toErrorData(error: unknown): UpmadeWidgetErrorData {
  const { code = 'failed', message, path } = (error ?? {}) as Partial<UpmadeWidgetErrorData>;
  return { code: error instanceof UpmadeWidgetError ? code : 'failed', message: message || String(error), path };
}
