import { SpreadsheetError } from './errors';
import { DEFAULT_COLS, DEFAULT_ROWS } from './limits';
import type { SpreadsheetData } from './types';

/** Orders closer together than this are spread out again. */
const MIN_STEP = 1e-9;
const SPREAD_STEP = 1e-3;

interface AxisEntry {
  readonly id: string;
  readonly order: number;
  readonly deleted: boolean;
}

/** The rows or the columns of a sheet in the order in which they stand. */
export class SheetAxis {
  /** The ids by position, without deleted ones. */
  public readonly ids: readonly string[];
  /** All of them, deleted ones included. */
  private readonly entries: readonly AxisEntry[];
  private readonly slots = new Map<string, number>();
  /** How many entries before a slot aren't deleted. */
  private readonly before: number[] = [];

  /** `count` rows or columns exist by default, with their number as id and order. */
  constructor(orders: SpreadsheetData['rows'], deleted: SpreadsheetData['deletedRows'], count: number) {
    const entries: AxisEntry[] = [];
    const add = (id: string, order: number) => entries.push({ id, order, deleted: deleted[id] === true });
    for (let i = 1; i <= count; i++) add(String(i), orders[i] ?? i);
    for (const id of Object.keys(orders)) if (!isDefaultId(id, count)) add(id, orders[id]);
    // The id breaks ties, so everyone sees the same order.
    entries.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    const ids: string[] = [];
    entries.forEach((entry, slot) => {
      this.slots.set(entry.id, slot);
      this.before.push(ids.length);
      if (!entry.deleted) ids.push(entry.id);
    });
    this.entries = entries;
    this.ids = ids;
  }

  public get length(): number {
    return this.ids.length;
  }

  /** The position of a row or column, or `undefined` if it is deleted or unknown. */
  public indexOf(id: string): number | undefined {
    const slot = this.slots.get(id);
    return slot === undefined || this.entries[slot].deleted ? undefined : this.before[slot];
  }

  public orderOf(id: string): number {
    const slot = this.slots.get(id);
    if (slot === undefined) throw new SpreadsheetError('range', `Unknown row or column "${id}".`);
    return this.entries[slot].order;
  }

  /**
   * The positions between two ends, whichever comes first. A deleted end moves inwards. `undefined` if nothing is left
   * or an end is unknown.
   */
  public span(a: string, b: string): { start: number; end: number; swapped: boolean } | undefined {
    const slotA = this.slots.get(a);
    const slotB = this.slots.get(b);
    if (slotA === undefined || slotB === undefined) return undefined;
    const last = Math.max(slotA, slotB);
    const start = this.before[Math.min(slotA, slotB)];
    const end = this.before[last] - (this.entries[last].deleted ? 1 : 0);
    return start > end ? undefined : { start, end, swapped: slotA > slotB };
  }

  /**
   * Finds orders for `count` rows or columns in front of `beforeId`, or at the end without one. `moving` are left out of
   * account, because they are about to get these orders. If there is no room, `spread` has new orders for the neighbours.
   */
  public place(
    beforeId: string | undefined,
    count: number,
    random: () => number,
    moving?: ReadonlySet<string>,
  ): { orders: number[]; spread: { [id: string]: number } } {
    const entries = moving ? this.entries.filter(entry => !moving.has(entry.id)) : this.entries;
    const slot = beforeId === undefined ? entries.length : entries.findIndex(entry => entry.id === beforeId);
    const high = entries[slot]?.order ?? (entries[slot - 1]?.order ?? 0) + 1;
    const low = entries[slot - 1]?.order ?? high - 1;
    const gap = high - low;
    // Two people who insert several rows in the same place get a block each instead of alternating rows.
    const step = gap / 64 / count;
    if (step >= MIN_STEP) {
      const start = low + gap * (0.125 + 0.625 * random());
      return { orders: Array.from({ length: count }, (_, i) => start + step * i), spread: {} };
    }
    return this.spreadOut(entries, slot, count);
  }

  /** Gives the neighbours of `slot` new orders with enough room between them. */
  private spreadOut(entries: readonly AxisEntry[], slot: number, count: number): ReturnType<SheetAxis['place']> {
    for (let reach = 8; ; reach *= 2) {
      const first = Math.max(0, slot - reach);
      const last = Math.min(entries.length, slot + reach);
      const size = last - first + count;
      // Beyond the first and the last one there is as much room as needed.
      const high = entries[last]?.order;
      const low = entries[first - 1]?.order ?? (high ?? size + 1) - size - 1;
      const step = ((high ?? low + size + 1) - low) / (size + 1);
      if (step < SPREAD_STEP && (first > 0 || last < entries.length)) continue;
      const orders: number[] = [];
      const spread: { [id: string]: number } = {};
      for (let i = 0; i < size; i++) {
        const order = low + step * (i + 1);
        const isNew = i >= slot - first && i < slot - first + count;
        if (isNew) orders.push(order);
        else spread[entries[first + i - (i < slot - first ? 0 : count)].id] = order;
      }
      return { orders, spread };
    }
  }
}

/** Where everything in a sheet stands. */
export interface SheetLayout {
  readonly rows: SheetAxis;
  readonly cols: SheetAxis;
}

type AxisCache = WeakMap<object, { deleted: object; axis: SheetAxis }>;
const rowAxes: AxisCache = new WeakMap();
const colAxes: AxisCache = new WeakMap();

/** The layout of the data. Cached for as long as the maps with orders and deletions are the same objects, so never change them in place. */
export function getLayout(data: Pick<SpreadsheetData, 'rows' | 'cols' | 'deletedRows' | 'deletedCols'>): SheetLayout {
  return {
    rows: getAxis(rowAxes, data.rows, data.deletedRows, DEFAULT_ROWS),
    cols: getAxis(colAxes, data.cols, data.deletedCols, DEFAULT_COLS),
  };
}

function getAxis(cache: AxisCache, orders: SpreadsheetData['rows'], deleted: SpreadsheetData['deletedRows'], count: number): SheetAxis {
  const cached = cache.get(orders);
  if (cached?.deleted === deleted) return cached.axis;
  const axis = new SheetAxis(orders, deleted, count);
  cache.set(orders, { deleted, axis });
  return axis;
}

/**
 * Names the current arrangement of rows and columns. Agents get it when they read and send it back when they write, so
 * that a cell name they read still means the same cell. Renumbering doesn't change it.
 */
export function layoutToken({ rows, cols }: SheetLayout): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const ids of [rows.ids, cols.ids]) {
    for (const id of ids) {
      for (let i = 0; i <= id.length; i++) {
        const code = i < id.length ? id.charCodeAt(i) : 0;
        a = Math.imul(a ^ code, 2654435761);
        b = Math.imul(b ^ code, 1597334677);
      }
    }
    a ^= ids.length;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** The key of the cell at a position. */
export function cellKey(layout: SheetLayout, row: number, col: number): string {
  return `${layout.rows.ids[row]}:${layout.cols.ids[col]}`;
}

/** The position of a cell, or `undefined` if its row or column is deleted. */
export function cellPosition(layout: SheetLayout, key: string): { row: number; col: number } | undefined {
  const colon = key.indexOf(':');
  const row = layout.rows.indexOf(key.slice(0, colon));
  const col = layout.cols.indexOf(key.slice(colon + 1));
  return row === undefined || col === undefined ? undefined : { row, col };
}

function isDefaultId(id: string, count: number): boolean {
  return /^[1-9]\d*$/.test(id) && Number(id) <= count;
}
