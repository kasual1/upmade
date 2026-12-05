import { errorResponse } from './errors';
import type { ChatHandlerCore } from './handler';
import type { UpmadeNodeArgs, UpmadeNodeOptions, UpmadeNodeRequest, UpmadeNodeResponse } from './types';
import {
  declaredLength,
  INVALID_BODY,
  isJsonContentType,
  NOT_JSON,
  parseBody,
  readBody,
  SERVER_FAILED,
  toBytes,
  TOO_LARGE,
} from './validate';

type Listener = (...args: unknown[]) => void;

/** Whether the response closed (the client left), and how to stop copying the answer then. */
interface Connection {
  closed: boolean;
  /** Set while the answer is copied: stops reading it, which aborts the model. */
  stopCopying?(): void;
}

/**
 * `handler.node()`: reads the body, aborts the model when the response closes, and copies the handler's Web
 * `Response` to Node's response, waiting for `drain` when the client reads slower than the model writes. All the
 * chat logic stays in the Web handler.
 */
export function createNodeHandler<C>(
  core: ChatHandlerCore<C>,
): (req: UpmadeNodeRequest, res: UpmadeNodeResponse, ...args: UpmadeNodeArgs<C>) => Promise<void> {
  return async function node(req, res, ...args) {
    const [context, init] = args as [C, UpmadeNodeOptions | undefined];
    if (res.destroyed) {
      // The client left before we started: there is nobody to answer.
      return;
    }
    const abort = new AbortController();
    const connection: Connection = { closed: false };
    const onClose: Listener = () => {
      connection.closed = true;
      // The user stopped the answer or left: stop talking to the model.
      if (!res.writableFinished) {
        abort.abort();
      }
      connection.stopCopying?.();
    };
    // First, so that a client that leaves while the body is read or the model starts is noticed too.
    res.on('close', onClose);
    // A broken response emits 'error'; without a listener that would crash the process.
    res.on('error', onClose);
    let response: Response | undefined;
    try {
      const body = await readNodeBody(req, init, core.maxBodyBytes);
      if (connection.closed) {
        return;
      }
      response = body instanceof Response ? body : await core.respond(body.value, abort.signal, context);
      if (connection.closed) {
        await response.body?.cancel().catch(ignore);
        return;
      }
      await send(res, response, connection);
    } catch (error) {
      core.report(error, context);
      // E.g. setHeader() threw before the answer was copied: stop the model, which nobody reads now.
      abort.abort();
      response?.body?.cancel().catch(ignore);
      fail(res);
    } finally {
      res.removeListener?.('close', onClose);
      res.removeListener?.('error', onClose);
    }
  };
}

/**
 * The body: `init.body`, else `req.body` when a body parser already read it, else the raw stream up to the size
 * limit. A `Response` when the body is refused.
 */
async function readNodeBody(
  req: UpmadeNodeRequest,
  init: UpmadeNodeOptions | undefined,
  maxBytes: number,
): Promise<{ value: unknown } | Response> {
  const given = init?.body !== undefined ? init.body : isPlaceholder(req) ? undefined : req.body;
  // Whatever read the body: e.g. Fastify parses text/plain into a string, which must not pass as JSON either.
  if (!isJsonContentType(req.headers['content-type'])) {
    // Browsers send other types from any site without asking first (no CORS preflight): never act on them.
    const response = errorResponse(NOT_JSON, 415);
    return given === undefined ? unread(response) : response;
  }
  if (given !== undefined) {
    const bytes = toBytes(given);
    if (!bytes) {
      // Already parsed, e.g. by express.json(): the limit still holds, measured as JSON.
      return checkParsedSize(given, req, maxBytes) ?? { value: given };
    }
    if (bytes.byteLength > maxBytes) {
      return errorResponse(TOO_LARGE, 413);
    }
    return parseBody(bytes) ?? errorResponse(INVALID_BODY, 400);
  }

  const length = declaredLength(req.headers['content-length']);
  if (length !== undefined && length > maxBytes) {
    return unread(errorResponse(TOO_LARGE, 413));
  }
  const iterate = req[Symbol.asyncIterator];
  if (typeof iterate !== 'function') {
    return errorResponse(INVALID_BODY, 400);
  }
  const iterator = iterate.call(req);
  let bytes: Awaited<ReturnType<typeof readBody>>;
  try {
    bytes = await readBody(() => iterator.next(), maxBytes);
  } catch {
    // The upload broke off, e.g. because the client went away.
    return errorResponse(INVALID_BODY, 400);
  }
  if (bytes === 'too-large') {
    // Not iterator.return(): it would destroy the socket before the client gets the answer.
    return unread(errorResponse(TOO_LARGE, 413));
  }
  const parsed = bytes === 'invalid' ? undefined : parseBody(bytes);
  return parsed ?? errorResponse(INVALID_BODY, 400);
}

/**
 * Express 4's empty placeholder: its body parser sets `req.body = {}` before it checks the content type, and leaves
 * the raw body unread when the type isn't its own.
 */
function isPlaceholder(req: UpmadeNodeRequest): boolean {
  const body = req.body;
  return (
    req.readableDidRead === false &&
    Object.prototype.toString.call(body) === '[object Object]' &&
    Reflect.ownKeys(body as object).length === 0
  );
}

/** A 413 for a parsed body over the limit, by its declared or its JSON size; a 400 when it isn't JSON at all. */
function checkParsedSize(body: unknown, req: UpmadeNodeRequest, maxBytes: number): Response | undefined {
  const length = declaredLength(req.headers['content-length']);
  if (length !== undefined && length > maxBytes) {
    return errorResponse(TOO_LARGE, 413);
  }
  let size: number;
  try {
    size = new TextEncoder().encode(JSON.stringify(body)).byteLength;
  } catch {
    // Circular, a BigInt, or nested too deep (RangeError).
    return errorResponse(INVALID_BODY, 400);
  }
  return size > maxBytes ? errorResponse(TOO_LARGE, 413) : undefined;
}

/** An answer to a body left (partly) unread: the connection can't be reused, as the rest of the body is still on it. */
function unread(response: Response): Response {
  response.headers.set('Connection', 'close');
  return response;
}

/** Copies a Web `Response` to Node's response. Stops, and cancels the body (which aborts the model), when it closes. */
async function send(res: UpmadeNodeResponse, response: Response, connection: Connection): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, name) => {
    res.setHeader(name, value);
  });
  res.flushHeaders?.();
  if (response.body) {
    const reader = response.body.getReader();
    let complete = false;
    // A read waiting for the model ends (done) as soon as the response closes.
    connection.stopCopying = () => void reader.cancel().catch(ignore);
    try {
      while (!connection.closed) {
        const { value, done } = await reader.read();
        if (done) {
          complete = !connection.closed;
          break;
        }
        if (!res.write(value) && !(await drained(res, connection))) {
          break;
        }
      }
    } finally {
      connection.stopCopying = undefined;
      if (!complete) {
        await reader.cancel().catch(ignore);
      }
    }
  }
  if (!res.writableEnded) {
    res.end();
  }
}

/** Waits until the response takes more data: `true` on 'drain', `false` when it closed. */
function drained(res: UpmadeNodeResponse, connection: Connection): Promise<boolean> {
  if (connection.closed) {
    return Promise.resolve(false);
  }
  return new Promise(resolve => {
    const done = (drain: boolean) => {
      res.removeListener?.('drain', onDrain);
      res.removeListener?.('close', onClose);
      res.removeListener?.('error', onClose);
      resolve(drain);
    };
    const onDrain: Listener = () => done(true);
    const onClose: Listener = () => done(false);
    res.on('drain', onDrain);
    res.on('close', onClose);
    res.on('error', onClose);
  });
}

/** Answers 500 when nothing was sent yet; ends the response either way. */
function fail(res: UpmadeNodeResponse): void {
  try {
    if (!res.headersSent && !res.destroyed) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.write(new TextEncoder().encode(JSON.stringify({ error: { message: SERVER_FAILED } })));
    }
  } catch {
    // The response is broken: just end it.
  }
  try {
    if (!res.writableEnded) {
      res.end();
    }
  } catch {
    // Nothing more to do.
  }
}

function ignore(): void {
  // Nothing to do.
}
