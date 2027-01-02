import { orderBetween } from '@upmade/widget/client';

interface Ordered {
  order: number;
}

/**
 * The `order` that puts a new item at `index`, and the new orders of other items if there is no number left between
 * the neighbours.
 */
export function orderAt(
  sorted: readonly (readonly [id: string, item: Ordered])[],
  index: number,
): { order: number; renumbered: { [id: string]: Ordered } } {
  const before = sorted[index - 1]?.[1].order;
  const after = sorted[index]?.[1].order;
  const order = orderBetween(before, after);
  if ((before === undefined || order > before) && (after === undefined || order < after)) {
    return { order, renumbered: {} };
  }
  const renumbered = sorted.map(([id], position) => [id, { order: position < index ? position + 1 : position + 2 }]);
  return { order: index + 1, renumbered: Object.fromEntries(renumbered) };
}
