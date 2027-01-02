/** Letters and digits without those that look alike. 32 of them, so that each byte gives an even choice. */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** A short random id for a new entry in the data, e.g. `k3m9xq2vbn`. */
export function newId(): string {
  // `crypto.randomUUID` is longer and missing on pages without https.
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), byte => ALPHABET[byte & 31]).join('');
}

/**
 * An `order` between two neighbours. Leave one out at the start or end of a list. After about 50 insertions at the
 * same place the numbers run out and it returns one of the neighbours; give the entries new orders then.
 */
export function orderBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined) {
    return after === undefined ? 1 : after - 1;
  }
  return after === undefined ? before + 1 : (before + after) / 2;
}

/**
 * The entries of an object as `[id, entry]`, sorted by `order`. Entries with the same order are sorted by id, so that
 * everybody sees the same list.
 */
export function sortByOrder<V extends { order: number }>(entries: Readonly<Record<string, V>>): [string, V][] {
  return Object.entries(entries).sort(([a, { order: x }], [b, { order: y }]) => x - y || (a < b ? -1 : 1));
}
