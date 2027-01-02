import { UPMADE_WIDGET_ERROR, UPMADE_WIDGET_LIMITS, type UpmadeWidgetMessage } from '../protocol';
import { toErrorData, UpmadeWidgetError } from './errors';
import { isObject } from './json';

/** The part of a `MessagePort` both sides use. */
export interface WidgetPort {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
  close(): void;
  /** From the test host, because Node.js can't import the blobs that browsers can. */
  importResource?(name: string): Promise<unknown>;
}

interface Settle<Result> {
  resolve: (result: Result) => void;
  reject: (error: unknown) => void;
}

type Params<Map, Method extends keyof Map> = Map[Method] extends { params: infer P } ? P : never;
type Result<Map, Method extends keyof Map> = Map[Method] extends { result: infer R } ? R : never;

export interface ConnectionHandlers<Requests, Notifications> {
  requests: {
    [Method in keyof Requests]: (
      params: Params<Requests, Method>,
      signal: AbortSignal,
    ) => Result<Requests, Method> | Promise<Result<Requests, Method>>;
  };
  notifications: { [Method in keyof Notifications]?: (params: Notifications[Method]) => void };
}

/** Puts a message into its form on the port: a string, or `[string, ...files]`. */
export function encodeMessage(message: UpmadeWidgetMessage, maxLength = Infinity): string | [string, ...Blob[]] {
  const files: Blob[] = [];
  const json = JSON.stringify(message, (_key, value: unknown) =>
    value instanceof Blob ? { $blob: files.push(value) - 1 } : value,
  );
  if (json.length > maxLength || files.some(file => file.size > UPMADE_WIDGET_LIMITS.file)) {
    throw new UpmadeWidgetError({ code: 'too-large', message: 'The message or one of its files is too large.' });
  }
  return files.length ? [json, ...files] : json;
}

/** The message with its files back in place, or `undefined` if it isn't one. */
export function decodeMessage(data: unknown): UpmadeWidgetMessage | undefined {
  const [json, ...files] = Array.isArray(data) ? data : [data];
  const withFiles = (_key: string, value: unknown): unknown =>
    isObject(value) && typeof value['$blob'] === 'number' ? files[value['$blob']] : value;
  try {
    const message: unknown = JSON.parse(json, files.length ? withFiles : undefined);
    return isObject(message) ? (message as UpmadeWidgetMessage) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * JSON-RPC 2.0 over a port. `Out…` is what this side may send, `In…` what it answers. Results are handed over while
 * the message is being handled, so they are processed in the order they arrive, like notifications.
 */
export class Connection<OutRequests, OutNotifications, InRequests, InNotifications> {
  private nextId = 1;
  private readonly open = new Map<number, Settle<unknown>>();
  private readonly running = new Map<number, AbortController>();

  constructor(
    private readonly port: WidgetPort,
    private readonly handlers: ConnectionHandlers<InRequests, InNotifications>,
    private readonly maxLength = Infinity,
  ) {
    port.onmessage = event => this.receive(event.data);
  }

  notify<Method extends keyof OutNotifications & string>(method: Method, params: OutNotifications[Method]): void {
    this.post({ jsonrpc: '2.0', method, params });
  }

  /** Sends a request and calls `settle` with the answer. Returns the request's id. Throws if it is too large. */
  send<Method extends keyof OutRequests & string>(
    method: Method,
    params: Params<OutRequests, Method>,
    settle: Settle<Result<OutRequests, Method>>,
  ): number {
    const id = this.nextId++;
    this.post({ jsonrpc: '2.0', id, method, params });
    this.open.set(id, settle as Settle<unknown>);
    return id;
  }

  request<Method extends keyof OutRequests & string>(
    method: Method,
    params: Params<OutRequests, Method>,
    signal?: AbortSignal,
  ): Promise<Result<OutRequests, Method>> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        throw signal.reason;
      }
      const end = () => signal?.removeEventListener('abort', cancel);
      const id = this.send(method, params, {
        resolve: result => (end(), resolve(result)),
        reject: error => (end(), reject(error)),
      });
      const cancel = () => {
        this.open.delete(id);
        this.post({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: id } });
        reject(signal!.reason);
      };
      signal?.addEventListener('abort', cancel, { once: true });
    });
  }

  /** Ends the connection: nothing more is received, and open requests are rejected. */
  close(reason: string): void {
    this.port.onmessage = null;
    this.port.close();
    for (const { reject } of this.open.values()) {
      reject(new UpmadeWidgetError({ code: 'gone', message: reason }));
    }
    this.open.clear();
    for (const controller of this.running.values()) {
      controller.abort();
    }
  }

  private post(message: UpmadeWidgetMessage, maxLength = this.maxLength): void {
    this.port.postMessage(encodeMessage(message, maxLength));
  }

  private receive(data: unknown): void {
    const message = decodeMessage(data);
    if (!message) {
      return;
    }
    if ('method' in message) {
      if ('id' in message) {
        this.answer(message.id, message.method, message.params);
      } else if (message.method === 'notifications/cancelled') {
        this.running.get((message.params as { requestId: number }).requestId)?.abort();
      } else {
        this.handlers.notifications[message.method as keyof InNotifications]?.(message.params as never);
      }
      return;
    }
    const settle = this.open.get(message.id);
    this.open.delete(message.id);
    if ('error' in message) {
      settle?.reject(new UpmadeWidgetError(message.error.data ?? { code: 'failed', message: message.error.message }));
    } else {
      settle?.resolve(message.result);
    }
  }

  /** A handler that returns without a promise is answered at once, before anything it changed can be reported. */
  private answer(id: number, method: string, params: unknown): void {
    const controller = new AbortController();
    const { signal } = controller;
    // Converted data is the one message that may be as long as the data itself.
    const maxLength = method === 'upmade/data/convert' ? UPMADE_WIDGET_LIMITS.data : this.maxLength;
    const succeed = (result: unknown) => {
      if (!signal.aborted) {
        this.post({ jsonrpc: '2.0', id, result }, maxLength);
      }
      this.running.delete(id);
    };
    const fail = (error: unknown) => {
      if (!signal.aborted) {
        const data = toErrorData(error);
        this.post({ jsonrpc: '2.0', id, error: { code: UPMADE_WIDGET_ERROR, message: data.message, data } });
      }
      this.running.delete(id);
    };
    this.running.set(id, controller);
    try {
      const handler = this.handlers.requests[method as keyof InRequests];
      if (!handler) {
        throw new UpmadeWidgetError({ code: 'not-found', message: `Unknown request "${method}".` });
      }
      const result = handler(params as never, signal);
      if (result instanceof Promise) {
        result.then(succeed).catch(fail);
      } else {
        succeed(result);
      }
    } catch (error) {
      fail(error);
    }
  }
}
