import type { UpmadeBaseObject } from '../classes/objects/base-object.class';
import type { UpmadeObjectConfig } from '../interfaces/object-config.interface';

export type UpmadeObjectConfigKey = keyof UpmadeObjectConfig;

/**
 * Resolves one `objectConfig` option for one object. Only a synchronous boolean counts: anything else,
 * including a promise or a thrown error, resolves to `fallback` and is reported through `onError`.
 */
export function resolveObjectConfigOption(
  config: UpmadeObjectConfig | null | undefined,
  key: UpmadeObjectConfigKey,
  object: UpmadeBaseObject<any>,
  fallback: boolean,
  onError?: (key: UpmadeObjectConfigKey, error: unknown) => void,
): boolean {
  const value = config?.[key];
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== 'function') {
    return value === true;
  }

  try {
    const result: unknown = value(object);
    if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
      onError?.(key, 'it must be synchronous; promises are not supported.');
      return fallback;
    }
    return typeof result === 'boolean' ? result : fallback;
  } catch (error) {
    onError?.(key, error);
    return fallback;
  }
}

/** Whether an object can be referenced in the chat, by `objectConfig.isReferenceable`. Defaults to `true`. */
export function isObjectReferenceable(
  config: UpmadeObjectConfig | null | undefined,
  object: UpmadeBaseObject<any>,
  onError?: (key: UpmadeObjectConfigKey, error: unknown) => void,
): boolean {
  return resolveObjectConfigOption(config, 'isReferenceable', object, true, onError);
}
