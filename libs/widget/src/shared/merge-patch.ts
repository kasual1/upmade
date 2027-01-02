import type { UpmadeWidgetPatch } from '../types';
import { isEmpty, isObject } from './json';

/** Skipped everywhere: assigning it would change an object's prototype. */
const PROTO = '__proto__';

const isSame = (a: unknown, b: unknown): boolean => {
  if (a === b) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isSame(item, b[index]));
  }
  return isObject(a) && isObject(b) && isEmpty(diff(a, b));
};

/** Arrays are values: everything inside is taken as it is, `null` included. */
const freezeCopy = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return Object.freeze(value.map(freezeCopy));
  }
  if (isObject(value)) {
    return Object.freeze(
      Object.fromEntries(Object.keys(value).flatMap(key => (key === PROTO ? [] : [[key, freezeCopy(value[key])]]))),
    );
  }
  return value;
};

const merge = (target: unknown, patch: unknown): unknown => {
  if (!isObject(patch)) {
    return isSame(target, patch) ? target : freezeCopy(patch);
  }
  const base = isObject(target) ? target : undefined;
  let result: Record<string, unknown> | undefined = base ? undefined : {};
  for (const key of Object.keys(patch)) {
    const value = patch[key];
    if (key === PROTO || value === undefined) {
      continue;
    }
    const current = result ?? base!;
    const exists = Object.hasOwn(current, key);
    if (value === null) {
      if (exists) {
        result ??= { ...base };
        delete result[key];
      }
      continue;
    }
    const merged = merge(exists ? current[key] : undefined, value);
    if (!exists || merged !== current[key]) {
      result ??= { ...base };
      result[key] = merged;
    }
  }
  return result ? Object.freeze(result) : base;
};

/**
 * `data` with a JSON Merge Patch (RFC 7396) applied. Changed objects are new and frozen; unchanged ones keep their
 * identity, so `data` itself comes back if nothing changed. A value equal to the old one counts as unchanged.
 */
export function applyPatch<D extends object>(data: D, patch: UpmadeWidgetPatch<D>): D {
  return merge(data, patch) as D;
}

/** The smallest patch that turns `from` into `to`. `{}` if they are equal. */
export function diff<D extends object>(from: D, to: D): UpmadeWidgetPatch<D> {
  const before = from as Record<string, unknown>;
  const after = to as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (before !== after) {
    for (const key of Object.keys(before)) {
      if (key !== PROTO && before[key] !== undefined && (!Object.hasOwn(after, key) || after[key] === undefined)) {
        patch[key] = null;
      }
    }
    for (const key of Object.keys(after)) {
      const value = after[key];
      const old = Object.hasOwn(before, key) ? before[key] : undefined;
      if (key === PROTO || value === undefined || value === old) {
        continue;
      }
      if (isObject(old) && isObject(value)) {
        const inner = diff(old, value);
        if (!isEmpty(inner)) {
          patch[key] = inner;
        }
      } else if (!isSame(old, value)) {
        patch[key] = value;
      }
    }
  }
  return patch as UpmadeWidgetPatch<D>;
}

/**
 * The part of `data` that a patch with the keys of `paths` can touch. `data` may be a patch too. Working on parts
 * instead of whole objects makes small changes of large data fast.
 */
export function pick(data: Record<string, unknown>, paths: Record<string, unknown>): Record<string, unknown> {
  const part: Record<string, unknown> = {};
  for (const key of Object.keys(paths)) {
    if (key !== PROTO && Object.hasOwn(data, key)) {
      const [value, within] = [data[key], paths[key]];
      part[key] = isObject(value) && isObject(within) ? pick(value, within) : value;
    }
  }
  return part;
}
