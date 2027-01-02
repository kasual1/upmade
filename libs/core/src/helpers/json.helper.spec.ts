import { JsonError, JsonHelper, type JsonObject } from './json.helper';

describe('JsonHelper', () => {
  describe('copy', () => {
    const errorOf = (value: unknown, options?: Parameters<typeof JsonHelper.copy>[1]): { message: string; path: string } => {
      try {
        JsonHelper.copy(value, options);
      } catch (error) {
        expect(error).toBeInstanceOf(JsonError);
        const { message, path } = error as JsonError;
        return { message, path };
      }
      throw new Error('Nothing was thrown.');
    };

    it('returns a deeply frozen copy of plain JSON', () => {
      const value = { a: [1, null, { b: 'x' }], c: Object.assign(Object.create(null), { d: -0.5 }), constructor: true };
      const copy = JsonHelper.copy(value) as typeof value;

      expect(copy).toEqual({ a: [1, null, { b: 'x' }], c: { d: -0.5 }, constructor: true });
      expect(copy.a).not.toBe(value.a);
      [copy, copy.a, copy.a[2], copy.c].forEach(part => expect(Object.isFrozen(part)).toBe(true));
    });

    it.each<[string, unknown, string]>([
      ['undefined', undefined, 'must not be undefined'],
      ['NaN', NaN, 'must be a finite number'],
      ['Infinity', -Infinity, 'must be a finite number'],
      ['a BigInt', BigInt(1), 'must be JSON, not a bigint'],
      ['a function', () => 1, 'must be JSON, not a function'],
      ['a symbol', Symbol('x'), 'must be JSON, not a symbol'],
      ['a date', new Date(), 'must be JSON, not a Date'],
      ['a map', new Map(), 'must be JSON, not a Map'],
      ['bytes', new Uint8Array(1), 'must be JSON, not a Uint8Array'],
      ['a wrapped string', new String('x'), 'must be JSON, not a String'],
    ])('refuses %s and says where it is', (_name, value, reason) => {
      expect(errorOf({ a: [0, { 'b/c': value }] })).toEqual({ message: `"a[1].b/c" ${reason}.`, path: '/a/1/b~1c' });
    });

    it('refuses holes in lists, circular values and deep nesting', () => {
      const circular: { self?: unknown } = {};
      circular.self = [circular];
      let deep: unknown = 1;
      for (let i = 0; i < 100_000; i++) {
        deep = [deep];
      }
      const shared = { x: 1 };

      // eslint-disable-next-line no-sparse-arrays
      expect(errorOf([1, , 2]).message).toBe('"data[1]" must not be undefined.');
      expect(errorOf(circular).message).toBe('"self[0]" must not contain itself.');
      expect(errorOf(deep).message).toContain('is nested deeper than 64 levels.');
      expect(JsonHelper.copy([shared, shared])).toEqual([{ x: 1 }, { x: 1 }]);
    });

    it('refuses keys that would not arrive as they are', () => {
      expect(errorOf(JSON.parse('{"a": {"__proto__": {"x": 1}}}'))).toEqual({
        message: '"a.__proto__" is not an allowed key.',
        path: '/a/__proto__',
      });
      expect(errorOf({ '\ud83d': 1 }).message).toContain('is not an allowed key.');
      expect(JsonHelper.copy({ '😀': '\ud83d' })).toEqual({ '😀': '\ud83d' });
    });

    it('names the value and asks whether to refuse more', () => {
      const refuse = (value: unknown, path: readonly (string | number)[]) =>
        value === null ? `must not be null (level ${path.length})` : undefined;

      expect(errorOf({ a: { b: null } }, { root: 'input', refuse }).message).toBe('"input.a.b" must not be null (level 2).');
      expect(errorOf(undefined, { root: 'output' }).message).toBe('"output" must not be undefined.');
      expect(JsonHelper.copy([null], { refuse })).toEqual([null]);
    });
  });

  it('writes paths for programs and for messages', () => {
    const path = ['elements', 'a/~', 3, 'x'];

    expect(JsonHelper.toPointer(path)).toBe('/elements/a~1~0/3/x');
    expect(path.slice(0, 2).map(String).map(JsonHelper.escapeKey).map(JsonHelper.unescapeKey)).toEqual(['elements', 'a/~']);
    expect(JsonHelper.toLabel(path)).toBe('elements.a/~[3].x');
    expect(JsonHelper.toLabel(path, 'input')).toBe('input.elements.a/~[3].x');
    expect(JsonHelper.toLabel(['a.b', '', '2:1'])).toBe('data["a.b"][""].2:1');
    expect(JsonHelper.toLabel(['k'.repeat(500)]).length).toBeLessThan(70);
    expect(JsonHelper.toLabel([])).toBe('data');
  });

  describe('applyPatch', () => {
    it.each<[JsonObject, JsonObject, JsonObject]>([
      // The examples of RFC 7396 whose patch is an object.
      [{ a: 'b' }, { a: 'c' }, { a: 'c' }],
      [{ a: 'b' }, { b: 'c' }, { a: 'b', b: 'c' }],
      [{ a: 'b' }, { a: null }, {}],
      [{ a: 'b', b: 'c' }, { a: null }, { b: 'c' }],
      [{ a: ['b'] }, { a: 'c' }, { a: 'c' }],
      [{ a: 'c' }, { a: ['b'] }, { a: ['b'] }],
      [{ a: { b: 'c' } }, { a: { b: 'd', c: null } }, { a: { b: 'd' } }],
      [{ a: [{ b: 'c' }] }, { a: [1] }, { a: [1] }],
      [{ e: 1 }, { a: 1 }, { e: 1, a: 1 }],
      [{}, { a: { bb: { ccc: null } } }, { a: { bb: {} } }],
    ])('turns %j with %j into %j', (target, patch, result) => {
      expect(JsonHelper.applyPatch(target, patch)).toEqual(result);
    });

    it('shares unchanged parts and returns the same object if nothing changes', () => {
      const target = { a: { x: 1 }, b: { y: [1, 2] } };

      expect(JsonHelper.applyPatch(target, { a: { x: 1, z: null }, b: { y: [1, 2] }, c: null })).toBe(target);
      const result = JsonHelper.applyPatch(target, { a: { x: 2 } });
      expect(result.b).toBe(target.b);
      expect(target).toEqual({ a: { x: 1 }, b: { y: [1, 2] } });
      expect(Object.isFrozen(result)).toBe(true);
    });

    it('never touches prototypes', () => {
      const result = JsonHelper.applyPatch({}, JSON.parse('{"__proto__": {"x": 1}, "constructor": {"y": 1}, "toString": null}'));

      expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
      expect(Object.keys(result)).toEqual(['constructor']);
      expect(result.constructor).toEqual({ y: 1 });
    });
  });

  describe('diff', () => {
    it('is the patch that turns one object into the other', () => {
      const from = { same: [1], gone: 1, text: 'a', object: { x: 1, y: { z: 1 } }, scalar: 1, list: [1] };
      const to = { same: [1], text: 'b', object: { y: {} }, scalar: { a: {} }, list: [1, null], empty: {} };
      const patch = JsonHelper.diff(from, to)!;

      expect(patch).toEqual({
        gone: null,
        text: 'b',
        object: { x: null, y: { z: null } },
        scalar: { a: {} },
        list: [1, null],
        empty: {},
      });
      expect(JsonHelper.applyPatch(from, patch)).toEqual(to);
      expect(JsonHelper.diff(from, { ...from, object: { x: 1, y: { z: 1 } } })).toBeUndefined();
    });

    it('can be limited to what a list of patches touches', () => {
      const from = { a: { x: 1, y: 1 }, b: { z: 1 } };
      const patches: JsonObject[] = [{ a: { x: 2 } }, { b: null }, { b: { w: 1 } }, { a: { x: 1 } }];
      const touched = JsonHelper.touchedKeys(patches);

      expect(touched).toEqual(new Map<string, unknown>([['a', new Map([['x', true]])], ['b', true]]));
      expect(JsonHelper.diff(from, patches.reduce(JsonHelper.applyPatch, from), touched)).toEqual({ b: { z: null, w: 1 } });
    });
  });
});
