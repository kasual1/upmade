import { copyJson, copyJsonObject, toPointer } from './json';

const errorOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    const { code, path, message } = error as { code: string; path: string; message: string };
    return { code, path, message };
  }
  return undefined;
};

describe('copyJson', () => {
  it('returns a frozen copy', () => {
    const original = { title: 'A', list: [1, { x: null }], nested: { deep: { done: true } } };
    const copy = copyJson(original, false) as typeof original;
    expect(copy).toEqual(original);
    expect(copy).not.toBe(original);
    expect(Object.isFrozen(copy.nested.deep)).toBe(true);
    expect(Object.isFrozen(copy.list)).toBe(true);
    expect(Object.isFrozen(copy.list[1])).toBe(true);
    original.nested.deep.done = false;
    expect(copy.nested.deep.done).toBe(true);
  });

  it('leaves out keys with undefined, as JSON does', () => {
    expect(copyJson({ a: 1, b: undefined }, true)).toStrictEqual({ a: 1 });
  });

  it('allows null as a value only on request, but always inside arrays', () => {
    expect(copyJson({ a: null }, true)).toEqual({ a: null });
    expect(copyJson({ a: [null, { b: null }] }, false)).toEqual({ a: [null, { b: null }] });
    expect(errorOf(() => copyJson({ a: { b: null } }, false))).toEqual({
      code: 'invalid',
      path: '/a/b',
      message: '"/a/b" must not be null. Leave the key out instead.',
    });
  });

  it.each([
    ['NaN', NaN, 'NaN'],
    ['Infinity', Infinity, 'Infinity'],
    ['a date', new Date(0), 'a Date'],
    ['a map', new Map(), 'a Map'],
    ['a file', new Blob([]), 'a Blob'],
    ['a function', () => 1, 'a function'],
    ['a bigint', 1n, 'a bigint'],
    ['a symbol', Symbol('x'), 'a symbol'],
    ['a hole in an array', [1, , 2], 'undefined'],
    ['an object with its own prototype', Object.create({ inherited: 1 }), 'a Object'],
  ])('refuses %s', (_name, value, description) => {
    expect(errorOf(() => copyJson({ 'a/b': value }, true))).toMatchObject({
      code: 'invalid',
      path: expect.stringMatching(/^\/a~1b/),
      message: expect.stringContaining(`must be JSON, not ${description}.`),
    });
  });

  it('accepts objects without a prototype', () => {
    expect(copyJson(Object.assign(Object.create(null), { a: 1 }), false)).toEqual({ a: 1 });
  });

  it('refuses the key "__proto__" at any depth', () => {
    const value = JSON.parse('{"a":[{"__proto__":{"polluted":true}}]}');
    expect(errorOf(() => copyJson(value, true))).toMatchObject({ code: 'invalid', path: '/a/0' });
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('refuses an object that contains itself', () => {
    const value: Record<string, unknown> = {};
    value['self'] = value;
    expect(errorOf(() => copyJson(value, true))?.message).toContain('nested too deeply or contains itself');
  });
});

describe('copyJsonObject', () => {
  it.each([[null], [[1]], ['text'], [1]])('refuses %j', value => {
    expect(errorOf(() => copyJsonObject(value, true))).toMatchObject({ code: 'invalid', path: '' });
  });
});

describe('toPointer', () => {
  it('escapes "~" and "/"', () => {
    expect(toPointer(['items', 'a/b', '~c'])).toBe('/items/a~1b/~0c');
    expect(toPointer([])).toBe('');
  });
});
