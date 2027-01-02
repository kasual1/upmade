import * as Y from 'yjs';
import {
  JsonError,
  JsonHelper,
  MAX_JSON_DEPTH,
  PROTOTYPE_KEY,
  type JsonObject,
  type JsonPath,
  type JsonValue,
  type TouchedKeys,
} from '../../helpers/json.helper';

const SEPARATOR = '/';

/** Longest key. Every value repeats the names of all objects it is in, so long names would multiply. */
const MAX_KEY_LENGTH = 1000;

/** Stored in place of an object. Its keys are entries of their own. */
const OBJECT_MARKER: JsonObject = Object.freeze({});

/** A checked change, ready to be written. */
export interface UpmadeWidgetDataChange {
  readonly before: JsonObject;
  readonly after: JsonObject;
  /** Exactly what differs between `before` and `after`. */
  readonly patch: JsonObject;
  /** The size of `after`, see `UpmadeWidgetDataMap.size`. */
  readonly size: number;
}

/**
 * A widget's data, stored in one flat `Y.Map`, so that people who change different values never overwrite each
 * other. A key is the path of a value, escaped like a JSON Pointer without its leading slash; the value is a
 * string, number, boolean or array, or `{}` for "an object exists here":
 *
 *     items         {}
 *     items/a       {}
 *     items/a/text  'Buy milk'
 *
 * A key counts only if all objects on its path exist. Others are leftovers, for example of an edit to an object
 * that someone else deleted at the same time. They are ignored, and removed when the object is created again.
 *
 * The data is kept as a plain object that is updated key by key, because reading the whole map for every change
 * is too slow for large data. Its owner passes the changed keys of every event of the map to `refresh`.
 */
export class UpmadeWidgetDataMap {
  private _data: JsonObject = OBJECT_MARKER;
  private _size = 0;
  /** What `takePatch` hasn't returned yet, as exact patches in order, and the data before the first of them. */
  private _patches: JsonObject[] = [];
  private _taken: JsonObject;
  private readonly _leftovers = new KeysByAncestor();

  constructor(private _map: Y.Map<unknown>) {
    this.readAll();
    this._taken = this._data;
  }

  /** A frozen copy of data that can be stored. Throws a `JsonError` if it isn't a plain JSON object. */
  static copy(data: unknown): JsonObject {
    return copyObject(data);
  }

  /** A frozen copy of a merge patch for such data. Throws a `JsonError` if it isn't a plain JSON object. */
  static copyPatch(patch: unknown): JsonObject {
    return copyObject(patch, true);
  }

  /** The stored form of new data. Throws a `JsonError` if it isn't a plain JSON object. */
  static create(data: unknown): Y.Map<unknown> {
    const map = new Y.Map<unknown>();
    setEntries(map, copyObject(data), '');
    return map;
  }

  /** The data as it was last read or written. Frozen; unchanged parts stay the same objects. */
  get data(): JsonObject {
    return this._data;
  }

  /** Length of the data as JSON. Counted from changes only, so it is up to one character per object too high. */
  get size(): number {
    return this._size;
  }

  /**
   * Checks a list of merge patches and works out what they change, without writing anything. Returns `null` if
   * there is nothing left to change. Throws a `JsonError` if they aren't plain JSON.
   */
  prepare(patches: readonly unknown[]): UpmadeWidgetDataChange | null {
    const checked = patches.map(UpmadeWidgetDataMap.copyPatch);
    const before = this._data;
    const merged = checked.reduce(JsonHelper.applyPatch, before);
    const patch = JsonHelper.diff(before, merged, JsonHelper.touchedKeys(checked));
    if (!patch) {
      return null;
    }
    // A list can delete a part and create it again as it was. Such parts have to stay the same objects.
    const after = checked.length > 1 ? JsonHelper.applyPatch(before, patch) : merged;
    return { before, after, patch, size: this._size + sizeChange(before, patch) };
  }

  /** Writes a prepared change with as few keys as possible. Call it in a transaction. */
  commit(change: UpmadeWidgetDataChange): void {
    if (change.before !== this._data) {
      throw new Error('The data has changed since this change was prepared.');
    }
    this.write(change.patch, change.before, '');
    this._data = change.after;
    this._size = change.size;
    this._patches.push(change.patch);
  }

  /**
   * Takes over keys of the map that may have changed, in any order. Keys that are up to date cost little, so the
   * event of an own `commit` can be passed as well.
   */
  refresh(keys: Iterable<string>): void {
    const before = this._data;
    const read = this.read(keys);
    if (this._data === before) {
      return;
    }
    const patch = JsonHelper.diff(before, this._data, touchedByKeys(read));
    if (patch) {
      this._size += sizeChange(before, patch);
      this._patches.push(patch);
    }
  }

  /** Reads another map from now on, for example after undo has replaced the stored one. */
  replaceMap(map: Y.Map<unknown>): void {
    const before = this._data;
    this._map = map;
    this.readAll();
    const patch = JsonHelper.diff(before, this._data);
    // Applied to the old data, so that equal parts stay the same objects.
    this._data = patch ? JsonHelper.applyPatch(before, patch) : before;
    if (patch) {
      this._patches.push(patch);
    }
  }

  /**
   * The exact difference between the data at the last call (or at the start) and now, or `undefined` if they are
   * equal. Whoever applies every returned patch in order has the same data.
   */
  takePatch(): JsonObject | undefined {
    const patches = this._patches;
    const from = this._taken;
    this._patches = [];
    this._taken = this._data;
    return patches.length > 1 ? JsonHelper.diff(from, this._data, JsonHelper.touchedKeys(patches)) : patches[0];
  }

  private readAll(): void {
    this._data = OBJECT_MARKER;
    this._leftovers.clear();
    this.read(this._map.keys());
    this._size = sizeOf(this._data);
  }

  /** Brings the data in line with these keys of the map, and returns them with the leftovers they may revive. */
  private read(keys: Iterable<string>): string[] {
    const all = new Set<string>();
    for (const key of keys) {
      // A map holds no list content, but a damaged document can report a change of one (null).
      if (typeof key === 'string') {
        all.add(key);
        this._leftovers.below(key).forEach(leftover => all.add(leftover));
      }
    }
    // Sorted, so that objects come before what is in them.
    const sorted = [...all].sort();
    const editable = new Set<JsonObject>();
    for (const key of sorted) {
      const path = parseKey(key);
      if (path) {
        this.readKey(key, path, editable);
      }
    }
    editable.forEach(Object.freeze);
    return sorted;
  }

  private readKey(key: string, path: string[], editable: Set<JsonObject>): void {
    const name = path.pop()!;
    const parent = this.objectAt(path);
    const value = parent && readValue(this._map.get(key));
    if (value === undefined) {
      if (this._map.has(key)) {
        this._leftovers.add(key);
      } else {
        this._leftovers.delete(key);
      }
      if (!parent) {
        return;
      }
    } else {
      this._leftovers.delete(key);
    }

    const before = JsonHelper.get(parent!, name);
    const isObject = JsonHelper.isObject(value);
    if (isObject ? JsonHelper.isObject(before) : JsonHelper.isSameValue(before, value)) {
      return;
    }
    if (JsonHelper.isObject(before)) {
      this.leaveBehind(before, key + SEPARATOR);
    }
    const target = this.edit(path, editable);
    if (value === undefined) {
      delete target[name];
    } else if (isObject) {
      const created: JsonObject = {};
      editable.add(created);
      target[name] = created;
    } else {
      target[name] = value;
    }
  }

  private objectAt(path: readonly string[]): JsonObject | undefined {
    let object = this._data;
    for (const name of path) {
      const next = JsonHelper.get(object, name);
      if (!JsonHelper.isObject(next)) {
        return undefined;
      }
      object = next;
    }
    return object;
  }

  /** The object at this path, to be changed in place: each object on the way is copied once per `read`. */
  private edit(path: readonly string[], editable: Set<JsonObject>): Record<string, JsonValue> {
    const copy = (object: JsonObject): Record<string, JsonValue> => {
      if (editable.has(object)) {
        return object as Record<string, JsonValue>;
      }
      const copied = { ...object };
      editable.add(copied);
      return copied;
    };
    let object = copy(this._data);
    this._data = object;
    for (const name of path) {
      const next = copy(object[name] as JsonObject);
      object[name] = next;
      object = next;
    }
    return object;
  }

  /** The object is gone: what the map still holds below it are leftovers. */
  private leaveBehind(object: JsonObject, prefix: string): void {
    for (const name of Object.keys(object)) {
      const key = prefix + JsonHelper.escapeKey(name);
      const value = object[name];
      if (this._map.has(key)) {
        this._leftovers.add(key);
      }
      if (JsonHelper.isObject(value)) {
        this.leaveBehind(value, key + SEPARATOR);
      }
    }
  }

  private write(patch: JsonObject, target: JsonObject, prefix: string): void {
    for (const name of Object.keys(patch)) {
      const key = prefix + JsonHelper.escapeKey(name);
      const before = JsonHelper.get(target, name);
      const value = patch[name];
      if (JsonHelper.isObject(value) && JsonHelper.isObject(before)) {
        this.write(value, before, key + SEPARATOR);
        continue;
      }
      if (value === null || JsonHelper.isObject(value) || JsonHelper.isObject(before)) {
        this.removeBelow(key, before);
      }
      this._leftovers.delete(key);
      if (value === null) {
        this._map.delete(key);
      } else if (JsonHelper.isObject(value)) {
        this._map.set(key, OBJECT_MARKER);
        setEntries(this._map, value, key + SEPARATOR);
      } else {
        this._map.set(key, value);
      }
    }
  }

  /** Removes everything below a key, leftovers included. */
  private removeBelow(key: string, value: JsonValue | undefined): void {
    for (const leftover of this._leftovers.below(key)) {
      this._leftovers.delete(leftover);
      this._map.delete(leftover);
    }
    if (!JsonHelper.isObject(value)) {
      return;
    }
    for (const name of Object.keys(value)) {
      const below = key + SEPARATOR + JsonHelper.escapeKey(name);
      this.removeBelow(below, value[name]);
      this._map.delete(below);
    }
  }
}

/** Keys that can be looked up by every key they are below. */
class KeysByAncestor {
  private readonly _below = new Map<string, Set<string>>();

  add(key: string): void {
    forEachAncestor(key, ancestor => {
      const keys = this._below.get(ancestor);
      if (keys) {
        keys.add(key);
      } else {
        this._below.set(ancestor, new Set([key]));
      }
    });
  }

  delete(key: string): void {
    if (this._below.size === 0) {
      return;
    }
    forEachAncestor(key, ancestor => {
      const keys = this._below.get(ancestor);
      if (keys?.delete(key) && keys.size === 0) {
        this._below.delete(ancestor);
      }
    });
  }

  below(key: string): string[] {
    const keys = this._below.get(key);
    return keys ? [...keys] : [];
  }

  clear(): void {
    this._below.clear();
  }
}

function forEachAncestor(key: string, callback: (ancestor: string) => void): void {
  for (let end = key.indexOf(SEPARATOR); end >= 0; end = key.indexOf(SEPARATOR, end + 1)) {
    callback(key.slice(0, end));
  }
}

function setEntries(map: Y.Map<unknown>, object: JsonObject, prefix: string): void {
  for (const name of Object.keys(object)) {
    const key = prefix + JsonHelper.escapeKey(name);
    const value = object[name];
    if (JsonHelper.isObject(value)) {
      map.set(key, OBJECT_MARKER);
      setEntries(map, value, key + SEPARATOR);
    } else {
      map.set(key, value);
    }
  }
}

/** Checks and copies data that is to be stored, or a patch. Only a patch may have `null`, which deletes a key. */
function copyObject(value: unknown, isPatch = false): JsonObject {
  const refuse = (entry: unknown, path: JsonPath): string | undefined => {
    // Arrays are stored as one value.
    if (path.some(key => typeof key === 'number')) {
      return undefined;
    }
    if (entry === null && !isPatch) {
      return 'must not be null, leave the key out instead';
    }
    return toKey(path).length > MAX_KEY_LENGTH ? 'has too long names on its path' : undefined;
  };
  const copy = JsonHelper.copy(value, { refuse });
  if (!JsonHelper.isObject(copy)) {
    throw new JsonError('"data" must be an object.', '');
  }
  return copy;
}

function toKey(path: JsonPath): string {
  return path.map(name => JsonHelper.escapeKey(String(name))).join(SEPARATOR);
}

/** The path a key stands for, or `null` for a key that no version of this class writes. */
function parseKey(key: string): string[] | null {
  if (key.length > MAX_KEY_LENGTH) {
    return null;
  }
  const path = key.split(SEPARATOR).map(JsonHelper.unescapeKey);
  return path.length > MAX_JSON_DEPTH || path.includes(PROTOTYPE_KEY) ? null : path;
}

/** A stored value as others may have written it: an empty object for the marker, `undefined` if it isn't valid. */
function readValue(stored: unknown): JsonValue | undefined {
  if (typeof stored === 'string' || typeof stored === 'boolean') {
    return stored;
  }
  if (typeof stored === 'number') {
    return Number.isFinite(stored) ? stored : undefined;
  }
  if (Array.isArray(stored)) {
    try {
      return JsonHelper.copy(stored);
    } catch {
      return undefined;
    }
  }
  const isMarker = JsonHelper.isObject(stored) && !(stored instanceof Y.AbstractType || stored instanceof Uint8Array);
  return isMarker ? OBJECT_MARKER : undefined;
}

/** Length as JSON, with a comma after every entry of an object. */
function sizeOf(value: JsonValue): number {
  if (!JsonHelper.isObject(value)) {
    return JSON.stringify(value).length;
  }
  return Object.keys(value).reduce((size, name) => size + entrySize(name, value[name]), 2);
}

function entrySize(name: string, value: JsonValue | undefined): number {
  return value === undefined || value === null ? 0 : JSON.stringify(name).length + 2 + sizeOf(value);
}

/** How much longer a patch makes an object. */
function sizeChange(target: JsonObject, patch: JsonObject): number {
  let change = 0;
  for (const name of Object.keys(patch)) {
    const before = JsonHelper.get(target, name);
    const after = patch[name];
    change +=
      JsonHelper.isObject(before) && JsonHelper.isObject(after)
        ? sizeChange(before, after)
        : entrySize(name, after) - entrySize(name, before);
  }
  return change;
}

/** The parts of the data that these keys can have changed. The keys have to be sorted. */
function touchedByKeys(keys: readonly string[]): TouchedKeys {
  const touched = new Map<string, TouchedKeys>();
  for (const key of keys) {
    const path = parseKey(key);
    if (!path) {
      continue;
    }
    const name = path.pop()!;
    let object: TouchedKeys | undefined = touched;
    for (const step of path) {
      let next = object.get(step);
      if (next === undefined) {
        next = new Map();
        object.set(step, next);
      }
      object = next;
      if (object === true) {
        break;
      }
    }
    if (object !== true) {
      object.set(name, true);
    }
  }
  return touched;
}
