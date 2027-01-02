import { UpmadeWidgetError } from './errors';

const MAX_DEPTH = 100;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isEmpty = (value: object): boolean => {
  for (const _key in value) {
    return false;
  }
  return true;
};

/** `['items', 'a/b']` as the JSON Pointer `/items/a~1b`. */
export const toPointer = (path: readonly string[]): string =>
  path.map(key => `/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');

const isPlain = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value);
  // An object from another window has that window's `Object.prototype`, whose prototype is `null` too.
  return prototype === null || Object.getPrototypeOf(prototype) === null;
};

const describe = (value: unknown): string => {
  if (typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'object') {
    return `a ${value!.constructor.name || 'class instance'}`;
  }
  return value === undefined ? 'undefined' : `a ${typeof value}`;
};

/**
 * A frozen copy of `value` that is surely JSON. Throws an `invalid` error with the path otherwise: a silent
 * conversion (`NaN` to `null`, a `Date` to a text) would make the page and the board differ.
 *
 * `null` as the value of a key is allowed only in patches and results, where it removes something or stands for
 * itself. In data it can't be stored. Inside arrays it is always fine. Keys with `undefined` are left out.
 */
export function copyJson(value: unknown, allowNull: boolean): unknown {
  const path: string[] = [];

  const fail = (message: string): never => {
    const pointer = toPointer(path);
    throw new UpmadeWidgetError({
      code: 'invalid',
      path: pointer,
      message: `${pointer ? `"${pointer}"` : 'The value'} ${message}`,
    });
  };

  const copy = (current: unknown, nullable: boolean): unknown => {
    if (typeof current === 'string' || typeof current === 'boolean' || Number.isFinite(current)) {
      return current;
    }
    if (current === null) {
      return nullable ? null : fail('must not be null. Leave the key out instead.');
    }
    if (path.length > MAX_DEPTH) {
      return fail('is nested too deeply or contains itself.');
    }
    if (Array.isArray(current)) {
      return Object.freeze(Array.from(current, (item, index) => copyAt(String(index), item, true)));
    }
    if (typeof current !== 'object' || !isPlain(current)) {
      return fail(`must be JSON, not ${describe(current)}.`);
    }
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(current)) {
      const item = (current as Record<string, unknown>)[key];
      if (key === '__proto__') {
        fail('must not have the key "__proto__".');
      }
      if (item !== undefined) {
        result[key] = copyAt(key, item, nullable);
      }
    }
    return Object.freeze(result);
  };

  const copyAt = (key: string, item: unknown, nullable: boolean): unknown => {
    path.push(key);
    const result = copy(item, nullable);
    path.pop();
    return result;
  };

  return copy(value, allowNull);
}

/** `copyJson` for a value that must be an object, such as data or a patch. */
export function copyJsonObject(value: unknown, allowNull: boolean): Record<string, unknown> {
  const copy = copyJson(value, allowNull);
  if (!isObject(copy)) {
    throw new UpmadeWidgetError({ code: 'invalid', message: 'The value must be an object.', path: '' });
  }
  return copy;
}
