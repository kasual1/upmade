import { elementBounds, findPageSize, fitInto, snap, unionRect } from './layout';
import type { DocumentRect } from './types';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const rect = (values: Partial<DocumentRect>): DocumentRect => ({
  kind: 'rect',
  order: 1,
  ...box(10, 10, 40, 20),
  ...values,
});

it('recognises page sizes in both directions', () => {
  expect(findPageSize({ width: 210, height: 297 })).toEqual({ name: 'a4', landscape: false });
  expect(findPageSize({ width: 279.4, height: 215.9 })).toEqual({ name: 'letter', landscape: true });
  expect(findPageSize({ width: 100, height: 100 })).toBeNull();
});

it('fits content inside and around a box', () => {
  expect(fitInto({ width: 200, height: 100 }, { width: 50, height: 50 })).toEqual({ width: 50, height: 25 });
  expect(fitInto({ width: 200, height: 100 }, { width: 50, height: 50 }, 'cover')).toEqual({ width: 100, height: 50 });
});

describe('elementBounds', () => {
  it('keeps an upright box', () => {
    expect(elementBounds(rect({}))).toEqual(box(10, 10, 40, 20));
  });

  it('swaps the sides of a box turned by 90 degrees around its centre', () => {
    const bounds = elementBounds(rect({ rotation: 90 }));
    expect(bounds.x).toBeCloseTo(20);
    expect(bounds.y).toBeCloseTo(0);
    expect(bounds.width).toBeCloseTo(20);
    expect(bounds.height).toBeCloseTo(40);
  });

  it('turns the direction of a line into a box', () => {
    const line = { kind: 'line', order: 1, ...box(50, 10, -30, 20) } as const;
    expect(elementBounds(line)).toEqual(box(20, 10, 30, 20));
  });
});

it('finds the box around several boxes', () => {
  expect(unionRect([box(0, 5, 10, 10), box(20, 0, 5, 5)])).toEqual(box(0, 0, 25, 15));
  expect(unionRect([])).toBeNull();
});

describe('snap', () => {
  const page = box(0, 0, 210, 297);

  it('moves a box to the nearest edge or middle and shows a guide', () => {
    const { dx, dy, guides } = snap(box(84, 50, 40, 20), [page], 2);
    expect(dx).toBe(1);
    expect(dy).toBe(0);
    expect(guides).toEqual([{ axis: 'x', position: 105, from: 0, to: 297 }]);
  });

  it('prefers the nearer of two targets', () => {
    expect(snap(box(10, 200, 20, 20), [box(8.5, 0, 5, 5), box(10.5, 20, 5, 5)], 2).dx).toBe(0.5);
  });

  it('does nothing outside the threshold', () => {
    expect(snap(box(30, 50, 40, 20), [page], 2)).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it('only looks at the edges that move while resizing', () => {
    const resized = box(1, 50, 103, 20);
    expect(snap(resized, [page], 2, { x: ['end'] }).dx).toBe(1);
    expect(snap(resized, [page], 2, { x: ['start'] }).dx).toBe(-1);
    expect(snap(resized, [page], 2, { y: ['end'] }).dx).toBe(0);
  });

  it('draws the guide along all boxes on it', () => {
    const { guides } = snap(box(10.4, 100, 20, 20), [box(10, 0, 5, 5), box(10, 200, 7, 5)], 1);
    expect(guides).toEqual([{ axis: 'x', position: 10, from: 0, to: 205 }]);
  });
});
