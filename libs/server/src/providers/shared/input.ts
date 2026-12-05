import type { UpmadeChatImagePart, UpmadeChatStopReason } from '../../protocol';

/** The input of a tool call: an object, or the raw text when it is not valid JSON, e.g. because it was cut off. */
export function parseToolInput(json: string): unknown {
  if (!json.trim()) {
    return {};
  }
  try {
    return JSON.parse(json);
  } catch {
    return json;
  }
}

/** Providers take the input of an earlier call as an object, also when it was cut off. */
export function toInputObject(input: unknown): Record<string, unknown> {
  const value = typeof input === 'string' ? parseToolInput(input) : input;
  return isPlainObject(value) ? value : {};
}

/** Gemini takes a tool result as an object. */
export function toResponseObject(output: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(output);
    return isPlainObject(value) ? value : { result: value };
  } catch {
    return { result: output };
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const IMAGE_TYPES = /^image\/(png|jpeg|webp|gif)$/;

/**
 * Whether an image part can go to a provider: a common image type, as base64 data or an http(s) URL. Other media
 * (PDF, video, audio) or `file:`/`gs:` URLs could make the provider read things the client shouldn't reach.
 */
export function isSupportedImage(part: UpmadeChatImagePart): boolean {
  if (!IMAGE_TYPES.test(String(part.mediaType).toLowerCase())) {
    return false;
  }
  if (typeof part.data === 'string' && part.data) {
    return true;
  }
  return typeof part.url === 'string' && /^https?:\/\//i.test(part.url);
}

export function cutOffOrEnd(cutOff: boolean): UpmadeChatStopReason {
  return cutOff ? 'max-tokens' : 'end';
}

/** A tool call ID for providers that don't name their calls. */
export function newCallId(prefix: string): string {
  return `${prefix}${globalThis.crypto.randomUUID()}`;
}
