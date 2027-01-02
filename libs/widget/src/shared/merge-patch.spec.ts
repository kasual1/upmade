import { createRandom } from '../test-utils/random';
import { applyPatch, diff, pick } from './merge-patch';

const apply = (data: object, patch: object) => applyPatch(data as Record<string, unknown>, patch) as any;

describe('applyPatch', () => {
  // Appendix A of RFC 7396, without the cases that replace the whole document.
  it.each([
    [{ a: 'b' }, { a: 'c' }, { a: 'c' }],
    [{ a: 'b' }, { b: 'c' }, { a: 'b', b: 'c' }],
    [{ a: 'b' }, { a: null }, {}],
    [{ a: 'b', b: 'c' }, { a: null }, { b: 'c' }],
    [{ a: ['b'] }, { a: 'c' }, { a: 'c' }],
    [{ a: 'c' }, { a: ['b'] }, { a: ['b'] }],
    [{ a: { b: 'c' } }, { a: { b: 'd', c: null } }, { a: { b: 'd' } }],
    [{ a: [{ b: 'c' }] }, { a: [1] }, { a: [1] }],
    [{}, { a: { bb: { ccc: null } } }, { a: { bb: {} } }],
    [{ a: 'text' }, { a: { b: 1 } }, { a: { b: 1 } }],
  ])('turns %j with %j into %j', (data, patch, expected) => {
    expect(apply(data, patch)).toStrictEqual(expected);
  });

  it('keeps the identity of everything that did not change', () => {
    const data = { a: { x: 1 }, b: { list: [1, { y: 2 }], z: 3 } };
    const next = apply(data, { b: { z: 4 } });
    expect(next.a).toBe(data.a);
    expect(next.b.list).toBe(data.b.list);
    expect(next.b).not.toBe(data.b);
    expect(data.b.z).toBe(3);
  });

  it('returns the same object if nothing changed', () => {
    const data = { a: { x: 1 }, list: [1, { y: [null] }] };
    expect(apply(data, {})).toBe(data);
    expect(apply(data, { a: { x: 1 }, list: [1, { y: [null] }], gone: null })).toBe(data);
  });

  it('freezes what it creates and copies arrays', () => {
    const list = [{ x: 1 }];
    const next = apply({}, { a: { list } });
    expect(Object.isFrozen(next)).toBe(true);
    expect(Object.isFrozen(next.a.list[0])).toBe(true);
    list[0]!.x = 2;
    expect(next.a.list[0].x).toBe(1);
  });

  it('treats names of Object.prototype as ordinary keys', () => {
    const next = apply({}, { constructor: { a: 1 }, toString: 'x' });
    expect(Object.keys(next)).toEqual(['constructor', 'toString']);
    expect(next.constructor).toStrictEqual({ a: 1 });
    expect(diff({}, next)).toStrictEqual(next);
    expect(apply(next, { constructor: null, hasOwnProperty: null })).toStrictEqual({ toString: 'x' });
  });

  it('skips "__proto__" at any depth', () => {
    const patch = JSON.parse(
      '{"__proto__":{"polluted":1},"a":{"__proto__":{"polluted":1}},"b":[{"__proto__":{"c":1}}]}',
    );
    const next = apply({}, patch);
    expect(next).toStrictEqual({ a: {}, b: [{}] });
    expect(next.a.polluted).toBeUndefined();
    expect(({} as { polluted?: number }).polluted).toBeUndefined();
  });
});

describe('diff', () => {
  it.each([
    [{ a: 1 }, { a: 1 }, {}],
    [{ a: 1, b: 2 }, { a: 1 }, { b: null }],
    [{ a: { x: 1, y: 2 } }, { a: { x: 1, z: 3 } }, { a: { y: null, z: 3 } }],
    [{ a: [1, 2] }, { a: [1, 2] }, {}],
    [{ a: [1, 2] }, { a: [2, 1] }, { a: [2, 1] }],
    [{ a: [{ x: 1 }] }, { a: [{ x: 1, y: null }] }, { a: [{ x: 1, y: null }] }],
    [{ a: { x: 1 } }, { a: 1 }, { a: 1 }],
    [{ a: 1 }, { a: {} }, { a: {} }],
    [{ a: { x: 1 } }, { a: [1] }, { a: [1] }],
    [{}, { a: {} }, { a: {} }],
    [{ a: undefined }, {}, {}],
    [{ a: 1 }, { a: undefined }, { a: null }],
  ])('of %j and %j is %j', (from, to, expected) => {
    expect(diff(from as object, to)).toStrictEqual(expected);
  });

  it('leads from any data to any other', () => {
    const random = createRandom(7);
    const value = (depth: number): unknown => {
      const kind = Math.floor(random() * (depth ? 6 : 4));
      return kind < 2
        ? Math.floor(random() * 3)
        : kind === 2
          ? [null, Math.floor(random() * 2)]
          : kind === 3
            ? 'text'
            : object(depth - 1);
    };
    const object = (depth: number): Record<string, unknown> =>
      Object.fromEntries(['a', 'b', 'c'].filter(() => random() < 0.6).map(key => [key, value(depth)]));
    for (let run = 0; run < 2000; run++) {
      const [from, to] = [object(3), object(3)];
      expect(apply(from, diff(from, to))).toStrictEqual(to);
    }
  });
});

describe('pick', () => {
  const data = { a: { b: 1, c: { d: 2 } }, e: [3], f: 4 };

  it.each<[object, object]>([
    [{}, {}],
    [{ a: { b: 9 }, x: 1 }, { a: { b: 1 } }],
    [{ a: null }, { a: { b: 1, c: { d: 2 } } }],
    [
      { a: { c: { x: 1 } }, f: { g: 1 } },
      { a: { c: {} }, f: 4 },
    ],
    [{ toString: 1 }, {}],
  ])('of the keys of %j is %j', (paths, expected) => {
    expect(pick(data, paths as Record<string, unknown>)).toStrictEqual(expected);
  });
});
