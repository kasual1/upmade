/** A JSON value. Read-only, because versions of the same data share their unchanged parts. */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonObject;

export interface JsonObject {
  readonly [key: string]: JsonValue;
}

/** Where a value is: keys of objects as strings, positions in arrays as numbers. */
export type JsonPath = readonly (string | number)[];

/** Which parts of a value may have changed: all of it, or only these keys. */
export type TouchedKeys = true | Map<string, TouchedKeys>;

/** A value that can't be stored as JSON. */
export class JsonError extends Error {
  constructor(
    message: string,
    /** As a JSON Pointer. */
    readonly path: string,
  ) {
    super(message);
  }
}

/** Assigning this key sets an object's prototype instead of a property. */
export const PROTOTYPE_KEY = '__proto__';

/** How deep values may be nested. Keeps recursion off the limits of the call stack. */
export const MAX_JSON_DEPTH = 64;

/** Longest key shown in a message. */
const MAX_LABEL_KEY_LENGTH = 60;

const NOTHING: JsonObject = Object.freeze({});

/** Halves of characters such as emojis without their other half. */
const LONE_SURROGATES = /\p{Surrogate}/gu;

/** Plain JSON and JSON Merge Patches (RFC 7396). */
export class JsonHelper {
  static isObject(value: unknown): value is JsonObject {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /** An object's own value, never an inherited one such as `constructor`. */
  static get(object: JsonObject, key: string): JsonValue | undefined {
    return Object.hasOwn(object, key) ? object[key] : undefined;
  }

  /** Whether two values that aren't both objects are equal. Arrays are compared as JSON. */
  static isSameValue(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
    return a === b || (Array.isArray(a) && Array.isArray(b) && JSON.stringify(a) === JSON.stringify(b));
  }

  /** Escapes a key for a JSON Pointer. */
  static escapeKey(key: string): string {
    return key.replace(/~/g, '~0').replace(/\//g, '~1');
  }

  static unescapeKey(key: string): string {
    return key.includes('~') ? key.replace(/~1/g, '/').replace(/~0/g, '~') : key;
  }

  static toPointer(path: JsonPath): string {
    return path.map(key => `/${JsonHelper.escapeKey(String(key))}`).join('');
  }

  /** A path for messages, such as `input.texts[3]`. `root` names the whole value; by default it is `data`, where needed. */
  static toLabel(path: JsonPath, root = ''): string {
    let label = root;
    for (const key of path) {
      if (typeof key === 'number') {
        label += `[${key}]`;
        continue;
      }
      const short = key.length > MAX_LABEL_KEY_LENGTH ? `${key.slice(0, MAX_LABEL_KEY_LENGTH)}…` : key;
      if (/^[^\s.[\]"]+$/.test(short)) {
        label += label ? `.${short}` : short;
      } else {
        label += `[${JSON.stringify(short)}]`;
      }
    }
    return label === '' || label.startsWith('[') ? `data${label}` : label;
  }

  /**
   * Replaces what is left of characters that were cut in half, for example when `slice()` ends inside an emoji. Sent
   * to others, they arrive like this anyway, and everybody should have the same text.
   */
  static toWellFormed(text: string): string {
    return text.replace(LONE_SURROGATES, '\uFFFD');
  }

  /**
   * A frozen copy of a value that comes from outside. Throws a `JsonError` for everything that JSON can't hold.
   * `root` names the value in messages. `refuse` can turn down more: it is called for every key of an object and
   * returns the reason, such as "must not be null".
   */
  static copy(
    value: unknown,
    options: { root?: string; refuse?: (value: unknown, path: JsonPath) => string | undefined } = {},
  ): JsonValue {
    const path: (string | number)[] = [];
    const parents: object[] = [];
    const fail = (reason: string): never => {
      throw new JsonError(`"${JsonHelper.toLabel(path, options.root)}" ${reason}.`, JsonHelper.toPointer(path));
    };

    const copyValue = (current: unknown): JsonValue => {
      if (typeof current === 'string') {
        return JsonHelper.toWellFormed(current);
      }
      if (typeof current === 'boolean') {
        return current;
      }
      if (current === null) {
        return null;
      }
      if (typeof current === 'number') {
        return Number.isFinite(current) ? current : fail('must be a finite number');
      }
      if (current === undefined) {
        return fail('must not be undefined');
      }
      if (typeof current !== 'object') {
        return fail(`must be JSON, not a ${typeof current}`);
      }
      if (parents.includes(current)) {
        return fail('must not contain itself');
      }
      parents.push(current);
      const copy = Array.isArray(current) ? copyArray(current) : copyObject(current);
      parents.pop();
      return Object.freeze(copy);
    };

    const copyArray = (current: unknown[]): JsonValue[] => {
      const copy: JsonValue[] = [];
      // Not `map`, which skips the holes of a sparse array.
      for (let index = 0; index < current.length; index++) {
        enter(index);
        copy.push(copyValue(current[index]));
        path.pop();
      }
      return copy;
    };

    const copyObject = (current: object): Record<string, JsonValue> => {
      const prototype = Object.getPrototypeOf(current);
      // The prototype of `Object.prototype` is null, also in another window.
      if (prototype !== null && Object.getPrototypeOf(prototype) !== null) {
        fail(`must be JSON, not a ${current.constructor?.name || 'special object'}`);
      }
      const copy: Record<string, JsonValue> = {};
      for (const key of Object.keys(current)) {
        enter(key);
        if (key === PROTOTYPE_KEY || key !== JsonHelper.toWellFormed(key)) {
          fail('is not an allowed key');
        }
        const entry = (current as Record<string, unknown>)[key];
        const reason = options.refuse?.(entry, path);
        if (reason) {
          fail(reason);
        }
        copy[key] = copyValue(entry);
        path.pop();
      }
      return copy;
    };

    const enter = (key: string | number): void => {
      path.push(key);
      if (path.length > MAX_JSON_DEPTH) {
        fail(`is nested deeper than ${MAX_JSON_DEPTH} levels`);
      }
    };

    return copyValue(value);
  }

  /**
   * The result of a merge patch: objects merge, `null` deletes, every other value replaces. Changes nothing in
   * place. Unchanged parts are the same objects as before, and `target` itself is returned if nothing changes.
   */
  static applyPatch(target: JsonObject, patch: JsonObject): JsonObject {
    let result: Record<string, JsonValue> | null = null;
    for (const key of Object.keys(patch)) {
      if (key === PROTOTYPE_KEY) {
        continue;
      }
      const before = JsonHelper.get(target, key);
      const value = patch[key];
      let after: JsonValue | undefined;
      if (JsonHelper.isObject(value)) {
        after = JsonHelper.isObject(before) ? JsonHelper.applyPatch(before, value) : JsonHelper.applyPatch(NOTHING, value);
      } else if (value !== null) {
        after = JsonHelper.isSameValue(before, value) ? before : value;
      }
      if (after === before) {
        continue;
      }
      result ??= { ...target };
      if (after === undefined) {
        delete result[key];
      } else {
        result[key] = after;
      }
    }
    return result ? Object.freeze(result) : target;
  }

  /**
   * The merge patch that turns `from` into `to`, or `undefined` if they are equal. With `touched`, keys outside
   * of it are taken as unchanged, so that a small change in a large object doesn't cost a look at every key.
   */
  static diff(from: JsonObject, to: JsonObject, touched: TouchedKeys = true): JsonObject | undefined {
    if (from === to) {
      return undefined;
    }
    const patch: Record<string, JsonValue> = {};
    let changed = false;
    const compare = (key: string, touchedBelow: TouchedKeys): void => {
      const before = JsonHelper.get(from, key);
      const after = JsonHelper.get(to, key);
      let difference: JsonValue | undefined;
      if (after === undefined) {
        difference = before === undefined ? undefined : null;
      } else if (JsonHelper.isObject(before) && JsonHelper.isObject(after)) {
        difference = JsonHelper.diff(before, after, touchedBelow);
      } else if (!JsonHelper.isSameValue(before, after)) {
        difference = after;
      }
      if (difference !== undefined) {
        patch[key] = difference;
        changed = true;
      }
    };
    if (touched === true) {
      for (const key of Object.keys(from)) {
        if (!Object.hasOwn(to, key)) {
          compare(key, true);
        }
      }
      for (const key of Object.keys(to)) {
        compare(key, true);
      }
    } else {
      touched.forEach((touchedBelow, key) => compare(key, touchedBelow));
    }
    return changed ? patch : undefined;
  }

  /** The keys that any of these patches can change. */
  static touchedKeys(patches: readonly JsonObject[]): TouchedKeys {
    const touched = new Map<string, TouchedKeys>();
    const add = (keys: Map<string, TouchedKeys>, patch: JsonObject): void => {
      for (const key of Object.keys(patch)) {
        const value = patch[key];
        const known = keys.get(key);
        if (known === true) {
          continue;
        }
        if (!JsonHelper.isObject(value)) {
          keys.set(key, true);
          continue;
        }
        const below = known ?? new Map<string, TouchedKeys>();
        keys.set(key, below);
        add(below, value);
      }
    };
    patches.forEach(patch => add(touched, patch));
    return touched;
  }
}
