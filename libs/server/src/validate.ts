import { UPMADE_CHAT_PROTOCOL_VERSION, type UpmadeChatRequest } from './protocol';
import type { UpmadeChatLimits } from './types';

/** The largest body by default: images and long conversations add up. */
export const DEFAULT_MAX_BODY_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_MESSAGES = 400;
const DEFAULT_MAX_TOOLS = 100;

/** The answer to a body that isn't a JSON object. */
export const INVALID_BODY = 'The body must be a JSON chat request.';
/** The answer to a body over `maxBodyBytes`. */
export const TOO_LARGE = 'The request is too large.';
/** The answer to unexpected errors of the handler or its hooks; the error itself goes to `onError`. */
export const SERVER_FAILED = 'The server could not handle the request.';
/** The answer to a body that isn't sent as JSON. */
export const NOT_JSON = 'Send chat requests as JSON (Content-Type: application/json).';
/** The answer to a body nested deeper than `MAX_DEPTH`. */
export const TOO_DEEP = 'The request is nested too deeply.';
/**
 * How deeply objects and arrays may nest in a request. A request uses about 6 levels for itself, tool inputs and
 * schemas rarely more than 20. Deeper ones would make `JSON.stringify` overflow its stack further on.
 */
export const MAX_DEPTH = 100;

const INVALID_MESSAGE = 'The request has an invalid message.';

/**
 * Checks the shape of a chat request. Returns the error message to answer with (status 400), or `undefined` when
 * the request is valid. Parts of unknown types pass, so that newer clients keep working: the models skip them.
 */
export function validateChatRequest(body: unknown, limits: UpmadeChatLimits = {}): string | undefined {
  if (!body || typeof body !== 'object') {
    return INVALID_BODY;
  }
  if (nestsDeeperThan(body, MAX_DEPTH)) {
    return TOO_DEEP;
  }
  const request = body as Partial<Record<keyof UpmadeChatRequest, unknown>>;
  if (request.version !== UPMADE_CHAT_PROTOCOL_VERSION) {
    return `Unsupported chat protocol version (expected ${UPMADE_CHAT_PROTOCOL_VERSION}).`;
  }
  if (!Array.isArray(request.messages) || !request.messages.length) {
    return 'The request has no messages.';
  }
  if (request.messages.length > (limits.maxMessages ?? DEFAULT_MAX_MESSAGES)) {
    return 'The conversation is too long. Start a new one.';
  }
  for (const message of request.messages as unknown[]) {
    const invalid = checkMessage(message, limits.allowImageUrls !== false);
    if (invalid) {
      return invalid;
    }
  }
  if (!Array.isArray(request.tools) || request.tools.length > (limits.maxTools ?? DEFAULT_MAX_TOOLS)) {
    return 'The request has invalid tools.';
  }
  for (const tool of request.tools as unknown[]) {
    if (
      !isPlainObject(tool) ||
      typeof tool.name !== 'string' ||
      !tool.name ||
      typeof tool.description !== 'string' ||
      !isPlainObject(tool.inputSchema)
    ) {
      return 'The request has an invalid tool.';
    }
  }
  if (request.system !== undefined && typeof request.system !== 'string') {
    return 'The system instructions must be text.';
  }
  if (request.context !== undefined && !isPlainObject(request.context)) {
    return 'The request context must be an object.';
  }
  return undefined;
}

function checkMessage(message: unknown, allowImageUrls: boolean): string | undefined {
  if (
    !isPlainObject(message) ||
    !['user', 'assistant', 'tool'].includes(message.role as string) ||
    !Array.isArray(message.parts) ||
    !isProviderData(message.providerData)
  ) {
    return INVALID_MESSAGE;
  }
  for (const part of message.parts as unknown[]) {
    if (!isPlainObject(part) || !isProviderData(part.providerData) || !isValidPart(part)) {
      return INVALID_MESSAGE;
    }
    // Not just "has data": an empty `data` would let the `url` through.
    if (part.type === 'image' && !allowImageUrls && (typeof part.data !== 'string' || !part.data)) {
      return 'Images must be sent as data, not as URLs.';
    }
  }
  return undefined;
}

/** Checks the fields of the known part types; other types only need a type. */
function isValidPart(part: Record<string, unknown>): boolean {
  switch (part.type) {
    case 'text':
      return typeof part.text === 'string';
    case 'image':
      return typeof part.mediaType === 'string' && (typeof part.data === 'string' || typeof part.url === 'string');
    case 'tool-call':
      return typeof part.id === 'string' && typeof part.name === 'string';
    case 'tool-result':
      // Any output: the session sends none when a tool returned `undefined`, and the handler turns it into text.
      return (
        typeof part.toolCallId === 'string' &&
        typeof part.name === 'string' &&
        (part.isError === undefined || typeof part.isError === 'boolean')
      );
    default:
      return typeof part.type === 'string';
  }
}

/** Whether objects and arrays in `value` nest deeper than `maxDepth`. Without recursion, so it can't overflow. */
function nestsDeeperThan(value: unknown, maxDepth: number): boolean {
  const pending: [unknown, number][] = [[value, 1]];
  for (let next = pending.pop(); next; next = pending.pop()) {
    const [current, depth] = next;
    if (typeof current !== 'object' || current === null) {
      continue;
    }
    if (depth > maxDepth) {
      return true;
    }
    for (const child of Object.values(current)) {
      if (typeof child === 'object' && child !== null) {
        pending.push([child, depth + 1]);
      }
    }
  }
  return false;
}

function isProviderData(value: unknown): boolean {
  return value === undefined || isPlainObject(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Whether a `Content-Type` is JSON: `application/json` or a `+json` type. Browsers send other types (e.g.
 * `text/plain`) from any site without asking the server first (no CORS preflight), so only JSON is taken.
 */
export function isJsonContentType(header: string | string[] | null | undefined): boolean {
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value !== 'string') {
    return false;
  }
  const type = value.toLowerCase().split(';')[0].trim();
  return type === 'application/json' || type.endsWith('+json');
}

/** The `Content-Length` a request announces, if any. */
export function declaredLength(header: string | string[] | null | undefined): number | undefined {
  const value = Array.isArray(header) ? header[0] : header;
  if (value === null || value === undefined || !value.trim()) {
    return undefined;
  }
  const length = Number(value);
  return Number.isFinite(length) && length >= 0 ? length : undefined;
}

/**
 * Reads a body's chunks up to `maxBytes`. Stops at the first chunk over the limit without reading on, so that the
 * caller decides what happens to the rest. Chunks are bytes or text; anything else makes the body invalid.
 */
export async function readBody(
  next: () => Promise<{ done?: boolean; value?: unknown }>,
  maxBytes: number,
): Promise<Uint8Array | 'too-large' | 'invalid'> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await next();
    if (done) {
      break;
    }
    const chunk = toBytes(value);
    if (!chunk) {
      return 'invalid';
    }
    length += chunk.byteLength;
    if (length > maxBytes) {
      return 'too-large';
    }
    chunks.push(chunk);
  }
  if (chunks.length === 1) {
    return chunks[0];
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Bytes of a body chunk or value: a `Uint8Array` (Node's `Buffer` is one), another typed array, an `ArrayBuffer`
 * or text. No `instanceof`: values can come from another realm.
 */
export function toBytes(value: unknown): Uint8Array | undefined {
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (Object.prototype.toString.call(value) === '[object ArrayBuffer]') {
    return new Uint8Array(value as ArrayBuffer);
  }
  if (typeof value === 'string') {
    return new TextEncoder().encode(value);
  }
  return undefined;
}

/** Parses a JSON body. `undefined` when it is empty or not JSON. */
export function parseBody(body: Uint8Array | string): { value: unknown } | undefined {
  const text = typeof body === 'string' ? body : new TextDecoder().decode(body);
  if (!text.trim()) {
    return undefined;
  }
  try {
    return { value: JSON.parse(text) };
  } catch {
    return undefined;
  }
}
