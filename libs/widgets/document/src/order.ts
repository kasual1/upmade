interface Ordered {
  order: number;
}

/** The entries in the order in which they are shown. Two people can pick the same `order`; then the id decides. */
export function sortByOrder<T extends Ordered>(items: { readonly [id: string]: T }): [id: string, item: T][] {
  return Object.entries(items).sort(([a, first], [b, second]) => first.order - second.order || (a < b ? -1 : 1));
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
  const order = before === undefined ? (after ?? 2) - 1 : after === undefined ? before + 1 : (before + after) / 2;
  if ((before === undefined || order > before) && (after === undefined || order < after)) {
    return { order, renumbered: {} };
  }
  const renumbered = sorted.map(([id], position) => [id, { order: position < index ? position + 1 : position + 2 }]);
  return { order: index + 1, renumbered: Object.fromEntries(renumbered) };
}
