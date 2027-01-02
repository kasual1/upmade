import { orderAt, sortByOrder } from './order';

it('sorts by order and then by id', () => {
  const items = { c: { order: 1 }, b: { order: 2 }, a: { order: 2 } };
  expect(sortByOrder(items).map(([id]) => id)).toEqual(['c', 'a', 'b']);
});

describe('orderAt', () => {
  const list = [
    ['a', { order: 1 }],
    ['b', { order: 2 }],
  ] as const;

  it('finds a number before, between and after the others', () => {
    expect(orderAt(list, 0)).toEqual({ order: 0, renumbered: {} });
    expect(orderAt(list, 1)).toEqual({ order: 1.5, renumbered: {} });
    expect(orderAt(list, 2)).toEqual({ order: 3, renumbered: {} });
    expect(orderAt([], 0)).toEqual({ order: 1, renumbered: {} });
  });

  it('gives all items new numbers if there is no room between two of them', () => {
    const equal = [
      ['a', { order: 5 }],
      ['b', { order: 5 }],
    ] as const;
    expect(orderAt(equal, 1)).toEqual({ order: 2, renumbered: { a: { order: 1 }, b: { order: 3 } } });
  });
});
