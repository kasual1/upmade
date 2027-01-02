import { newId, orderBetween, sortByOrder } from './helpers';

describe('newId', () => {
  it('returns short ids that don’t repeat', () => {
    const ids = Array.from({ length: 5000 }, newId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(id => /^[a-km-np-z2-9]{10}$/.test(id))).toBe(true);
  });
});

describe('orderBetween', () => {
  it.each([
    [undefined, undefined, 1],
    [3, undefined, 4],
    [undefined, 3, 2],
    [1, 2, 1.5],
    [-1, 1, 0],
  ])('of %p and %p is %p', (before, after, expected) => {
    expect(orderBetween(before, after)).toBe(expected);
  });

  it('leaves room for about 50 insertions at the same place', () => {
    let after = 2;
    let insertions = 0;
    while (orderBetween(1, after) > 1 && orderBetween(1, after) < after) {
      after = orderBetween(1, after);
      insertions++;
    }
    expect(insertions).toBeGreaterThanOrEqual(50);
  });
});

describe('sortByOrder', () => {
  it('sorts by order and then by id', () => {
    const entries = { c: { order: 1 }, a: { order: 2 }, b: { order: 1 }, d: { order: -1 } };
    expect(sortByOrder(entries).map(([id]) => id)).toEqual(['d', 'b', 'c', 'a']);
    expect(sortByOrder(entries)[0]![1]).toBe(entries.d);
  });

  it('survives entries without an order, which merged data can contain', () => {
    expect(sortByOrder({ a: { order: 1 }, b: {} } as never)).toHaveLength(2);
  });
});
