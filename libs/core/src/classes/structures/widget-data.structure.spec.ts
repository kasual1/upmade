import * as Y from 'yjs';
import { UpmadeWidgetDataMap } from './widget-data.structure';
import { JsonHelper, type JsonObject, type JsonValue } from '../../helpers/json.helper';

// Real Yjs on purpose: the merging these tests pin is what Yjs does with the stored keys.

/** One person's copy of a board with one widget. */
class Client {
  readonly doc = new Y.Doc({ gcFilter: item => !(item.content instanceof Y.ContentType) });
  readonly map = this.doc.getMap<unknown>('data');
  readonly store: UpmadeWidgetDataMap;
  /** Built from the reported patches alone, as a widget's page does it. */
  page: JsonObject;
  /** The data at the last report. */
  reported: JsonObject;
  /** Undo that keeps what others wrote in the meantime. */
  readonly careful = new Y.UndoManager(this.map, { trackedOrigins: new Set(['careful']), captureTimeout: 0 });
  /** Undo that replaces what others wrote in the meantime. */
  readonly forceful = new Y.UndoManager(this.map, {
    trackedOrigins: new Set(['forceful']),
    captureTimeout: 0,
    ignoreRemoteMapChanges: true,
  });

  constructor(source?: Client) {
    if (source) {
      source.sendTo(this);
    }
    this.store = new UpmadeWidgetDataMap(this.map);
    this.page = this.store.data;
    this.reported = this.store.data;
    this.map.observe(event => this.store.refresh(event.keysChanged));
  }

  get data(): JsonObject {
    return this.store.data;
  }

  update(patches: unknown[], origin = 'careful'): boolean {
    const change = this.store.prepare(patches);
    if (change) {
      this.doc.transact(() => this.store.commit(change), origin);
    }
    return change !== null;
  }

  sendTo(other: Client): void {
    Y.applyUpdate(other.doc, Y.encodeStateAsUpdate(this.doc, Y.encodeStateVector(other.doc)), 'remote');
  }

  /** Takes the next patch, as the page would receive it. */
  report(): JsonObject | undefined {
    const patch = this.store.takePatch();
    if (patch) {
      this.page = JsonHelper.applyPatch(this.page, patch);
    }
    this.reported = this.data;
    return patch;
  }
}

function connect(...clients: Client[]): void {
  for (let round = 0; round < 2; round++) {
    clients.forEach(from => clients.forEach(to => from !== to && from.sendTo(to)));
  }
}

function start(data: unknown): Client {
  const client = new Client();
  client.update([data], 'start');
  client.report();
  return client;
}

/** The stored keys with their values. */
const stored = (client: Client) => client.map.toJSON();

/** Reads the whole map in the simplest way, as the reference for the incremental reader. */
function readAll(map: Y.Map<unknown>): JsonObject {
  const objects = new Map<string, Record<string, JsonValue>>([['[]', {}]]);
  const paths = [...map.keys()].map(key => ({ key, path: key.split('/').map(JsonHelper.unescapeKey) }));
  for (const { key, path } of paths.sort((a, b) => a.path.length - b.path.length)) {
    const name = path[path.length - 1];
    const parent = objects.get(JSON.stringify(path.slice(0, -1)));
    const value = map.get(key);
    if (!parent || name === '__proto__' || value === null || value instanceof Uint8Array || value instanceof Y.Map) {
      continue;
    }
    if (JsonHelper.isObject(value)) {
      parent[name] = {};
      objects.set(JSON.stringify(path), parent[name] as Record<string, JsonValue>);
    } else {
      parent[name] = value as JsonValue;
    }
  }
  return objects.get('[]')!;
}

describe('UpmadeWidgetDataMap', () => {
  describe('storage', () => {
    it('stores one entry per value and an empty object for every object', () => {
      const client = start({ title: 'To do', items: { a: { text: 'Milk', done: false, tags: ['x', null] } }, empty: {} });

      expect(stored(client)).toEqual({
        'title': 'To do',
        'items': {},
        'items/a': {},
        'items/a/text': 'Milk',
        'items/a/done': false,
        'items/a/tags': ['x', null],
        'empty': {},
      });
      expect(new UpmadeWidgetDataMap(client.map).data).toEqual(client.data);
    });

    it('creates the stored form of new data', () => {
      const data = { 'a/b': { '~c': 1, '': { '': 2 } }, '': { x: true }, 'list': [{ n: null }] };
      const doc = new Y.Doc();
      doc.getMap('widgets').set('w', UpmadeWidgetDataMap.create(data));
      const map = doc.getMap('widgets').get('w') as Y.Map<unknown>;

      expect([...map.keys()].sort()).toEqual(['', '/x', 'a~1b', 'a~1b/', 'a~1b//', 'a~1b/~0c', 'list']);
      expect(new UpmadeWidgetDataMap(map).data).toEqual(data);
    });

    it('refuses data that is not a plain JSON object, before it writes anything', () => {
      const client = start({ a: 1 });

      expect(() => UpmadeWidgetDataMap.create([1])).toThrow('"data" must be an object.');
      expect(() => UpmadeWidgetDataMap.create({ a: null })).toThrow('"a" must not be null, leave the key out instead.');
      expect(() => client.store.prepare([{ a: 2 }, { b: { c: NaN } }])).toThrow('"b.c" must be a finite number.');
      expect(() => client.store.prepare([JSON.parse('{"__proto__": 1}')])).toThrow('"__proto__" is not an allowed key.');
      expect(() => client.store.prepare([null])).toThrow('"data" must be an object.');
      expect(stored(client)).toEqual({ a: 1 });
    });

    it('ignores what other programs may have stored in the map', () => {
      const client = start({ a: { b: 1 } });
      const entries: [string, unknown][] = [
        ['a/__proto__', {}],
        ['a/__proto__/polluted', true],
        ['__proto__', {}],
        ['a/null', null],
        ['a/bytes', new Uint8Array([1])],
        ['a/shared', new Y.Map()],
        ['a/list', [undefined]],
        ['missing/x', 1],
        ['long'.repeat(300), 1],
        ['/'.repeat(100), 1],
      ];
      client.doc.transact(() => entries.forEach(([key, value]) => client.map.set(key, value)));

      expect(client.data).toEqual({ a: { b: 1 } });
      expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
      expect(new UpmadeWidgetDataMap(client.map).data).toEqual({ a: { b: 1 } });
    });
  });

  describe('writing', () => {
    it('writes only keys whose value changes', () => {
      const client = start({ a: { x: 1, y: [1, 2], z: 'z' }, b: 1 });
      const set = jest.spyOn(client.map, 'set');
      const remove = jest.spyOn(client.map, 'delete');

      expect(client.update([{ a: { x: 1, y: [1, 2] }, b: 1, c: null }])).toBe(false);
      expect(client.update([{ a: { x: 5 } }, { a: { x: 1 } }])).toBe(false);
      expect(set).not.toHaveBeenCalled();

      // Deleted and created again in one list: only the difference is written.
      client.update([{ a: null }, { a: { x: 2, z: 'z' } }]);
      expect(set.mock.calls).toEqual([['a/x', 2]]);
      expect(remove.mock.calls).toEqual([['a/y']]);
      expect(client.report()).toEqual({ a: { x: 2, y: null } });
    });

    it('applies the patches of a list in order without losing a null', () => {
      const client = start({ a: { old: 1 } });
      client.update([{ a: null }, { a: { b: { c: 1 } } }, { a: { b: { c: null, d: 2 } } }]);

      expect(client.data).toEqual({ a: { b: { d: 2 } } });
    });

    it('removes everything below a deleted or replaced object', () => {
      const client = start({ a: { b: { c: 1 }, d: 2 }, e: { f: { g: 1 } } });
      client.update([{ a: null, e: 5 }]);

      expect(stored(client)).toEqual({ e: 5 });
    });

    it('removes leftovers when an object is created, also those without any stored parent', () => {
      const client = start({ keep: 1 });
      client.doc.transact(() => {
        client.map.set('a/x', 1);
        client.map.set('a/b/c/d', 1);
        client.map.set('ab/x', 1);
      });
      expect(client.data).toEqual({ keep: 1 });

      client.update([{ a: { y: 2 } }]);
      expect(client.data).toEqual({ keep: 1, a: { y: 2 } });
      expect(stored(client)).toEqual({ 'keep': 1, 'a': {}, 'a/y': 2, 'ab/x': 1 });
    });

    it('refuses a change that was prepared for older data', () => {
      const client = start({ a: 1 });
      const change = client.store.prepare([{ a: 2 }])!;
      client.update([{ a: 3 }]);

      expect(() => client.store.commit(change)).toThrow('has changed');
      expect(client.data).toEqual({ a: 3 });
    });

    it('does not keep references to the values it was given', () => {
      const client = start({});
      const list = [{ n: 1 }];
      const patch = { a: { list } };
      client.update([patch]);
      list[0].n = 2;

      expect(client.data).toEqual({ a: { list: [{ n: 1 }] } });
      expect(stored(client)['a/list']).toEqual([{ n: 1 }]);
    });
  });

  describe('merging', () => {
    it('keeps both changes to different values of one object', () => {
      const a = start({ items: { i: { text: 'Milk', done: false } } });
      const b = new Client(a);
      a.update([{ items: { i: { text: 'Bread' } } }]);
      b.update([{ items: { i: { done: true } } }]);
      connect(a, b);

      expect(a.data).toEqual({ items: { i: { text: 'Bread', done: true } } });
      expect(b.data).toEqual(a.data);
    });

    it('keeps both parts of an object that two people create at once', () => {
      const a = start({});
      const b = new Client(a);
      a.update([{ cells: { A1: { v: 1 } } }]);
      b.update([{ cells: { A1: { bold: true }, B1: { v: 2 } } }]);
      connect(a, b);

      expect(a.data).toEqual({ cells: { A1: { v: 1, bold: true }, B1: { v: 2 } } });
      expect(b.data).toEqual(a.data);
    });

    it('lets a deletion win over an edit inside, and keeps the rest of the edit out of a new object', () => {
      const a = start({ items: { i: { text: 'Milk' } } });
      const b = new Client(a);
      a.update([{ items: { i: null } }]);
      b.update([{ items: { i: { note: 'fresh' } } }]);
      connect(a, b);

      expect(a.data).toEqual({ items: {} });
      expect(b.data).toEqual({ items: {} });
      expect(stored(b)).toEqual({ 'items': {}, 'items/i/note': 'fresh' });

      b.update([{ items: { i: { text: 'Bread' } } }]);
      connect(a, b);
      expect(a.data).toEqual({ items: { i: { text: 'Bread' } } });
    });

    it('shows what others changed in an object again when its deletion is undone', () => {
      const a = start({ items: { i: { text: 'Milk', more: { x: 1 } } } });
      const b = new Client(a);
      a.update([{ items: { i: null } }]);
      b.update([{ items: { i: { note: 'fresh', more: { y: 2 } } } }]);
      connect(a, b);
      b.report();

      a.careful.undo();
      connect(a, b);
      const all = { text: 'Milk', note: 'fresh', more: { x: 1, y: 2 } };
      expect(a.data).toEqual({ items: { i: all } });
      expect(b.data).toEqual(a.data);
      expect(b.report()).toEqual({ items: { i: all } });
    });

    it('agrees on one value when an object and a plain value are written at once', () => {
      const a = start({ a: 1 });
      const b = new Client(a);
      a.update([{ a: { x: 1 } }]);
      b.update([{ a: 'text' }]);
      connect(a, b);

      expect(a.data).toEqual(b.data);
      a.update([{ a: null }]);
      expect(stored(a)).toEqual({});
    });
  });

  describe('reporting', () => {
    it('reports one exact patch for everything since the last call', () => {
      const client = start({ a: { x: 1, y: 1 }, b: 1 });
      client.update([{ a: { x: 2 } }]);
      client.update([{ a: { y: null } }]);
      client.update([{ b: 2 }]);
      client.update([{ b: 1 }]);

      expect(client.report()).toEqual({ a: { x: 2, y: null } });
      expect(client.report()).toBeUndefined();
    });

    it('reports nothing if the data is the same again', () => {
      const client = start({ a: { x: 1 } });
      client.update([{ a: null }]);
      client.update([{ a: { x: 1 } }]);

      expect(client.report()).toBeUndefined();
    });

    it('can write twice in one transaction', () => {
      const client = start({ a: {} });
      client.doc.transact(() => {
        client.store.commit(client.store.prepare([{ a: { b: {} } }])!);
        client.store.commit(client.store.prepare([{ a: { b: { c: 1 } } }])!);
        expect(client.data).toEqual({ a: { b: { c: 1 } } });
      });

      expect(client.report()).toEqual({ a: { b: { c: 1 } } });
    });

    it('goes on with another map and reports the difference', () => {
      const client = start({ a: { x: 1 }, b: { y: 1 } });
      const { b } = client.data;
      const other = new Y.Doc().getMap<unknown>('other');
      Object.entries({ 'a': {}, 'a/x': 2, 'b': {}, 'b/y': 1, 'c': true }).forEach(([key, value]) => other.set(key, value));
      client.store.replaceMap(other);

      expect(client.store.takePatch()).toEqual({ a: { x: 2 }, c: true });
      expect(client.data.b).toBe(b);
    });
  });

  it('keeps unchanged parts the same objects and freezes the data', () => {
    const a = start({ x: { deep: { n: 1 } }, y: { list: [1] } });
    const b = new Client(a);
    const { x, y } = b.data;
    a.update([{ x: { m: 1 } }]);
    a.sendTo(b);

    expect(b.data.y).toBe(y);
    expect(b.data.x).not.toBe(x);
    expect((b.data.x as JsonObject).deep).toBe((x as JsonObject).deep);
    for (const part of [b.data, b.data.x, b.data.y, (b.data.y as JsonObject).list, a.data.x]) {
      expect(Object.isFrozen(part)).toBe(true);
    }
  });

  it('counts the size from changes', () => {
    const client = start({ a: { x: 1 }, list: [1, 2, 3] });
    for (const patch of [{ b: { c: { d: 'text "quoted"' } } }, { a: null }, { b: { c: 5 } }, { list: [] }, { b: null }]) {
      const change = client.store.prepare([patch])!;
      client.update([patch]);
      const exact = JSON.stringify(client.data).length;
      expect(client.store.size).toBe(change.size);
      expect(client.store.size).toBeGreaterThanOrEqual(exact);
      expect(client.store.size).toBeLessThanOrEqual(exact + 4);
    }
  });

  it('touches only the changed keys of large data', () => {
    const cells = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`c${i}`, { v: i, f: `=A${i}` }]));
    const a = start({ cells });
    const b = new Client(a);
    const reads = [a, b].map(client => jest.spyOn(client.map, 'get'));
    const scans = [a, b].flatMap(client => [jest.spyOn(client.map, 'keys'), jest.spyOn(client.map, 'forEach')]);
    a.update([{ cells: { c7: { v: 8 } } }]);
    a.sendTo(b);

    expect(b.report()).toEqual({ cells: { c7: { v: 8 } } });
    reads.forEach(read => expect(read.mock.calls).toEqual([['cells/c7/v']]));
    scans.forEach(scan => expect(scan).not.toHaveBeenCalled());
  });

  /**
   * Three people with both kinds of undo, who exchange their changes at random times. After every step the
   * incremental reader has to agree with a full read of the map, and the page with the reader.
   */
  it('always agrees with a full read of the map', () => {
    const keys = ['a', 'b', 'a/b', '~', '', '.', 'constructor'];

    for (let seed = 1; seed <= 50; seed++) {
      const random = createRandom(seed);
      const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
      const value = (depth: number, patch: boolean): unknown => {
        const kind = random();
        if (kind < 0.45 && depth < 4) {
          const count = Math.floor(random() * 3);
          return Object.fromEntries(Array.from({ length: count }, () => [pick(keys), value(depth + 1, patch)]));
        }
        return patch && kind < 0.65 ? null : pick([0, 1, 'x', true, [], [1, null], [{ a: 1 }]]);
      };
      const object = (patch: boolean) =>
        Object.fromEntries(Array.from({ length: 1 + Math.floor(random() * 2) }, () => [pick(keys), value(1, patch)]));

      const first = start(object(false));
      const clients = [first, new Client(first), new Client(first)];
      const check = (client: Client, step: string, singleChange = true) => {
        const before = client.reported;
        const patch = client.report();
        const reference = readAll(client.map);
        try {
          expect(client.data).toEqual(reference);
          expect(client.page).toEqual(reference);
          expect(patch).not.toEqual({});
          if (singleChange) {
            expectShared(before, client.data, patch ?? {});
          }
          expectSize(client);
        } catch (error) {
          throw new Error(`Seed ${seed}, ${step}: ${(error as Error).message}`);
        }
      };

      for (let step = 0; step < 60; step++) {
        const client = pick(clients);
        const kind = random();
        let name = 'update';
        if (kind < 0.4) {
          const patches = Array.from({ length: 1 + Math.floor(random() * 2) }, () => object(true));
          const before = new Map(client.map.entries());
          const wrote = client.update(patches, pick(['careful', 'forceful', 'other']));
          const after = new Map(client.map.entries());
          const same = after.size === before.size && [...after].every(([key, stored]) => before.get(key) === stored);
          expect(wrote).toBe(!same);
        } else if (kind < 0.5) {
          // Keys that this class would not write, or not in this order.
          name = 'foreign write';
          client.doc.transact(() => {
            for (let i = 0; i < 3; i++) {
              const path = Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick([...keys, '__proto__']));
              const key = path.map(JsonHelper.escapeKey).join('/');
              if (random() < 0.3) {
                client.map.delete(key);
              } else {
                client.map.set(key, pick<unknown>([{}, {}, 1, null, new Uint8Array(1), new Y.Map()]));
              }
            }
          });
        } else if (kind < 0.7) {
          name = 'undo or redo';
          const undoManager = pick([client.careful, client.forceful]);
          if (random() < 0.65) {
            undoManager.undo();
          } else {
            undoManager.redo();
          }
        } else {
          name = 'sync';
          const other = pick(clients.filter(candidate => candidate !== client));
          client.sendTo(other);
          check(other, `step ${step} (${name})`);
        }
        check(client, `step ${step} (${name})`);
      }

      connect(...clients);
      clients.forEach(client => {
        check(client, 'end', false);
        expect(client.data).toEqual(first.data);
        expect(new UpmadeWidgetDataMap(client.map).data).toEqual(first.data);
      });
    }
  });
});

/** Parts that the patch doesn't mention have to be the same objects. */
function expectShared(before: JsonObject, after: JsonObject, patch: JsonObject): void {
  for (const key of Object.keys(after)) {
    const from = JsonHelper.get(before, key);
    const change = JsonHelper.get(patch, key);
    if (change === undefined) {
      expect(JsonHelper.isSameValue(from, after[key])).toBe(true);
    } else if (JsonHelper.isObject(from) && JsonHelper.isObject(after[key])) {
      expectShared(from, after[key] as JsonObject, change as JsonObject);
    }
  }
}

function expectSize(client: Client): void {
  const text = JSON.stringify(client.data);
  const objects = text.split('{').length;
  expect(client.store.size).toBeGreaterThanOrEqual(text.length);
  expect(client.store.size).toBeLessThanOrEqual(text.length + objects);
}

function createRandom(seed: number): () => number {
  let state = seed * 104729;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) | 0;
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}
