import { cellName, parseRange, rangeName } from './address';
import { SpreadsheetError } from './errors';
import { FORMAT_DEFAULTS, FORMAT_PROPERTIES, getFormat, inferNumberFormat } from './formats';
import {
  BROKEN_REFERENCE,
  decodeFormula,
  encodeFormula,
  isFormula,
  mapReferences,
  resolveReference,
  shiftFormula,
  shiftReference,
  storeReference,
  type Reference,
  type ResolvedReference,
} from './formula';
import { cellKey, cellPosition, getLayout, type SheetAxis, type SheetLayout } from './layout';
import { MAX_CELLS, MAX_COLS, MAX_ROWS, MAX_SIZE, MIN_SIZE } from './limits';
import { PatchBuilder } from './patch';
import type {
  SpreadsheetBorders,
  SpreadsheetData,
  SpreadsheetFormat,
  SpreadsheetFormatChange,
  SpreadsheetInput,
  SpreadsheetPatch,
  SpreadsheetRange,
  SpreadsheetResult,
  SpreadsheetValue,
} from './types';
import { parseInput, parseNumberFormat, toInputText } from './values';

/*
 * Every change to a sheet, as a function from the data to a patch. They take positions, counted from 0, and don't
 * change the data themselves.
 */

/** Rows and columns work the same way. */
export type SheetAxisName = 'rows' | 'cols';

/** Copied cells. Formulas and ids stay valid when someone changes the sheet before it is pasted. */
export interface SpreadsheetClip {
  readonly rows: readonly string[];
  readonly cols: readonly string[];
  readonly cells: readonly (readonly (SpreadsheetValue | undefined)[])[];
  readonly formats: readonly (readonly Partial<SpreadsheetFormat>[])[];
}

// ── Reading ──

/** The smallest range from A1 that holds all filled cells, or `undefined` for an empty sheet. */
export function getUsedRange(data: SpreadsheetData): SpreadsheetRange | undefined {
  const layout = getLayout(data);
  let bottom = -1;
  let right = -1;
  for (const key of Object.keys(data.cells)) {
    const position = cellPosition(layout, key);
    if (!position) continue;
    bottom = Math.max(bottom, position.row);
    right = Math.max(right, position.col);
  }
  return bottom < 0 ? undefined : { top: 0, left: 0, bottom, right };
}

/** What an editor shows for a cell: the formula in A1 form or the value in the notation of the language. */
export function getInputText(data: SpreadsheetData, row: number, col: number, locale?: string): string {
  const layout = getLayout(data);
  const value = data.cells[cellKey(layout, row, col)];
  if (value === undefined) return '';
  return isFormula(value) ? decodeFormula(value, layout) : toInputText(value, getFormat(data, layout, row, col).number, locale);
}

// ── Values ──

/** Sets single cells by name, e.g. `{ A1: 'Total', B1: '=SUM(B2:B9)' }`. Texts are read as if someone had typed them. */
export function setCells(data: SpreadsheetData, cells: { readonly [name: string]: SpreadsheetInput }, locale?: string): SpreadsheetPatch {
  const layout = getLayout(data);
  const builder = new PatchBuilder(data);
  for (const [name, input] of Object.entries(cells)) {
    const range = parseRange(name, layout.rows.length, layout.cols.length);
    if (range.top !== range.bottom || range.left !== range.right) {
      throw new SpreadsheetError('range', `"${name}" is a range. Name single cells, e.g. "B2".`);
    }
    enter(data, layout, builder, range.top, range.left, input, locale);
  }
  return builder.build();
}

/** Writes a table with its upper left corner at a position. `undefined` leaves a cell as it is, `null` empties it. */
export function setRange(
  data: SpreadsheetData,
  row: number,
  col: number,
  values: readonly (readonly (SpreadsheetInput | undefined)[])[],
  locale?: string,
): SpreadsheetPatch {
  const layout = getLayout(data);
  const width = values.reduce((max, line) => Math.max(max, line.length), 0);
  checkFits(layout, row, col, values.length, width);
  checkCount(values.length * width);
  const builder = new PatchBuilder(data);
  values.forEach((line, i) => line.forEach((input, j) => enter(data, layout, builder, row + i, col + j, input, locale)));
  return builder.build();
}

/** Empties the cells of a range. Their formats stay. */
export function clearRange(data: SpreadsheetData, range: SpreadsheetRange): SpreadsheetPatch {
  const layout = getLayout(data);
  const builder = new PatchBuilder(data);
  for (const key of Object.keys(data.cells)) {
    if (isInside(cellPosition(layout, key), range)) builder.setCell(key, undefined);
  }
  return builder.build();
}

function enter(
  data: SpreadsheetData,
  layout: SheetLayout,
  builder: PatchBuilder,
  row: number,
  col: number,
  input: SpreadsheetInput | undefined,
  locale?: string,
): void {
  if (input === undefined) return;
  if (typeof input === 'number' && !Number.isFinite(input)) {
    throw new SpreadsheetError('range', `${cellName(row, col)} can't be set to ${input}.`);
  }
  const key = cellKey(layout, row, col);
  const parsed = typeof input === 'string' ? parseInput(input, locale) : input === null ? undefined : { value: input, number: undefined };
  if (!parsed) return builder.setCell(key, undefined);

  const numberFormatOf = (r: number, c: number) => builder.getFormat('number', cellKey(layout, r, c)) ?? getFormat(data, layout, r, c).number;
  const current = numberFormatOf(row, col);
  if (isFormula(parsed.value)) {
    const stored = encodeFormula(parsed.value, layout);
    builder.setCell(key, stored);
    const inferred = current ? undefined : inferNumberFormat(stored, layout, numberFormatOf);
    if (inferred) builder.setFormat('number', key, inferred);
    return;
  }
  builder.setCell(key, parsed.value);
  if (parsed.number && !isSameUnit(parsed.number, current)) builder.setFormat('number', key, parsed.number);
}

/** Typing `7 %` into a cell that shows percent with two digits keeps the digits. */
function isSameUnit(a: string, b: string | undefined): boolean {
  const first = parseNumberFormat(a);
  const second = b ? parseNumberFormat(b) : undefined;
  return first?.kind === second?.kind && first?.currency === second?.currency;
}

// ── Rows and columns ──

/**
 * Inserts empty rows or columns in front of a position. They take over the format that both neighbours share, so a row
 * inside a list looks like the list, and a row below a bold header doesn't turn bold.
 */
export function insertLines(data: SpreadsheetData, axis: SheetAxisName, at: number, count: number, random: () => number = Math.random): SpreadsheetPatch {
  const lines = getLayout(data)[axis];
  const max = axis === 'rows' ? MAX_ROWS : MAX_COLS;
  if (!Number.isInteger(at) || at < 0 || at > lines.length) {
    throw new SpreadsheetError('range', `Can't insert ${nameOf(axis)} at ${at + 1}, the sheet has ${lines.length}.`);
  }
  if (!Number.isInteger(count) || count < 1 || lines.length + count > max) {
    throw new SpreadsheetError('limit', `A sheet can have at most ${max} ${nameOf(axis)}. It has ${lines.length}, so ${count} can't be added.`);
  }
  const builder = new PatchBuilder(data);
  const { orders, spread } = lines.place(lines.ids[at], count, random);
  const added = orders.map(order => ({ id: newLineId(random), order }));
  for (const [id, order] of Object.entries(spread)) builder.setOrder(axis, id, order);
  for (const { id, order } of added) builder.setOrder(axis, id, order);

  const before = lines.ids[at - 1];
  const after = lines.ids[at];
  if (before === undefined || after === undefined) return builder.build();
  for (const property of FORMAT_PROPERTIES) {
    for (const [key, value] of Object.entries(data.formats[property] ?? {})) {
      const [line, other] = splitKey(key, axis);
      if (line !== before || data.formats[property][joinKey(after, other, axis)] !== value) continue;
      for (const { id } of added) builder.setFormat(property, joinKey(id, other, axis), value);
    }
  }
  return builder.build();
}

/** Deletes rows or columns with everything in them. Ranges across them shrink, other references to them break. */
export function deleteLines(data: SpreadsheetData, axis: SheetAxisName, from: number, count: number): SpreadsheetPatch {
  const lines = getLayout(data)[axis];
  checkLines(data, axis, from, count);
  if (count === lines.length) throw new SpreadsheetError('limit', `At least one of the ${nameOf(axis)} has to stay.`);
  const builder = new PatchBuilder(data);
  const deleted = new Set(lines.ids.slice(from, from + count));
  for (const id of deleted) {
    builder.deleteLine(axis, id);
    builder.setSize(axis, id, undefined);
  }
  for (const key of Object.keys(data.cells)) {
    if (deleted.has(splitKey(key, axis)[0])) builder.setCell(key, undefined);
  }
  for (const property of FORMAT_PROPERTIES) {
    for (const key of Object.keys(data.formats[property] ?? {})) {
      if (deleted.has(splitKey(key, axis)[0])) builder.setFormat(property, key, undefined);
    }
  }
  return builder.build();
}

/**
 * Moves rows or columns in front of a position. References to a cell follow it. A range keeps its size when something
 * moves within it, and loses what moves out of it.
 */
export function moveLines(data: SpreadsheetData, axis: SheetAxisName, from: number, count: number, to: number, random: () => number = Math.random): SpreadsheetPatch {
  const layout = getLayout(data);
  const lines = layout[axis];
  checkLines(data, axis, from, count);
  if (!Number.isInteger(to) || to < 0 || to > lines.length) {
    throw new SpreadsheetError('range', `Can't move ${nameOf(axis)} to ${to + 1}, the sheet has ${lines.length}.`);
  }
  if (to >= from && to <= from + count) return {};
  const builder = new PatchBuilder(data);
  const moving = new Set(lines.ids.slice(from, from + count));
  const { orders, spread } = lines.place(lines.ids[to], count, random, moving);
  const changed: { [id: string]: number } = { ...spread };
  [...moving].forEach((id, i) => (changed[id] = orders[i]));
  for (const [id, order] of Object.entries(changed)) builder.setOrder(axis, id, order);

  const next = getLayout({ ...data, [axis]: { ...data[axis], ...changed } });
  const [start, end] = axis === 'rows' ? (['top', 'bottom'] as const) : (['left', 'right'] as const);
  rewriteFormulas(data, builder, (reference, match) => {
    const old = reference.end && resolveReference(reference, layout);
    if (!old || old.kind === (axis === 'rows' ? 'columns' : 'rows')) return match;
    const [first, last] = rangeAfterMove(lines.ids, next[axis], moving, old[start], old[end]);
    return keepIfSame(match, reference, { ...old, [start]: first, [end]: last }, next);
  });
  return builder.build();
}

/** Where a range lies after some of its lines or others have moved. */
function rangeAfterMove(ids: readonly string[], next: SheetAxis, moving: ReadonlySet<string>, start: number, end: number): [number, number] {
  const members = ids.slice(start, end + 1);
  const staying = members.filter(id => !moving.has(id));
  const positionOf = (id: string) => next.indexOf(id)!;
  if (staying.length === 0) return [positionOf(members[0]), positionOf(members[members.length - 1])];
  let first = positionOf(staying[0]);
  let last = positionOf(staying[staying.length - 1]);
  const moved = new Set(members.filter(id => moving.has(id)));
  while (moved.has(next.ids[first - 1])) first--;
  while (moved.has(next.ids[last + 1])) last++;
  return [first, last];
}

/** Sets the height of rows or the width of columns in pixels. `null` goes back to the default. */
export function resizeLines(data: SpreadsheetData, axis: SheetAxisName, from: number, count: number, size: number | null): SpreadsheetPatch {
  checkLines(data, axis, from, count);
  const builder = new PatchBuilder(data);
  for (const id of getLayout(data)[axis].ids.slice(from, from + count)) {
    builder.setSize(axis, id, size === null ? undefined : Math.round(Math.min(Math.max(size, MIN_SIZE), MAX_SIZE)));
  }
  return builder.build();
}

// ── Sorting ──

/**
 * Sorts the rows of a range by one of its columns. Empty cells come last, numbers before texts. Rows with the same value
 * keep their order. `valueAt` returns what a cell shows, so that formulas sort by their result.
 *
 * Rows that are empty beside the range move as a whole. Then someone else's edit at the same time stays with its row.
 * Otherwise only the cells of the range change places.
 */
export function sortRange(
  data: SpreadsheetData,
  range: SpreadsheetRange,
  by: number,
  descending: boolean,
  valueAt: (row: number, col: number) => SpreadsheetResult,
  { locale, random = Math.random }: { locale?: string; random?: () => number } = {},
): SpreadsheetPatch {
  const { top, left, bottom, right } = range;
  if (by < left || by > right) throw new SpreadsheetError('range', `The column to sort by has to be part of ${rangeName(range)}.`);
  const layout = getLayout(data);
  const used = getUsedRange(data);
  if (!used || used.bottom < top) return {};
  const last = Math.min(bottom, used.bottom);
  const collator = new Intl.Collator(locale, { numeric: true });
  const sorted = Array.from({ length: last - top + 1 }, (_, i) => ({ from: top + i, value: valueAt(top + i, by) }));
  sorted.sort((a, b) => compare(a.value, b.value, descending, collator));
  /** The new position of each row of the range. */
  const targets = new Map(sorted.map(({ from }, i) => [from, top + i]));
  if (sorted.every(({ from }, i) => from === top + i)) return {};

  const builder = new PatchBuilder(data);
  const isAlone = Object.keys(data.cells).every(key => {
    const position = cellPosition(layout, key);
    return !position || position.row < top || position.row > last || (position.col >= left && position.col <= right);
  });
  if (isAlone) moveWholeRows(data, layout, builder, top, last, targets, random);
  else moveCellsOnly(data, layout, builder, { top, left, bottom: last, right }, targets);
  return builder.build();
}

function moveWholeRows(
  data: SpreadsheetData,
  layout: SheetLayout,
  builder: PatchBuilder,
  top: number,
  bottom: number,
  targets: ReadonlyMap<number, number>,
  random: () => number,
): void {
  const { rows } = layout;
  const ids = rows.ids.slice(top, bottom + 1);
  let orders = ids.map(id => rows.orderOf(id));
  let changed: { [id: string]: number } = {};
  if (orders.some((order, i) => i > 0 && order === orders[i - 1])) {
    // Two rows that were inserted at the same time can share an order. Then the id would decide, not the sorting.
    const placed = rows.place(rows.ids[bottom + 1], ids.length, random, new Set(ids));
    orders = placed.orders;
    changed = { ...placed.spread };
  }
  ids.forEach((id, i) => (changed[id] = orders[targets.get(top + i)! - top]));
  for (const [id, order] of Object.entries(changed)) builder.setOrder('rows', id, order);

  const next = getLayout({ ...data, rows: { ...data.rows, ...changed } });
  rewriteFormulas(data, builder, (reference, match, key) => {
    const old = resolveReference(reference, layout);
    const from = rows.indexOf(key.slice(0, key.indexOf(':')));
    if (!old || from === undefined) return match;
    return keepIfSame(match, reference, referenceAfterSort(old, from, targets.get(from) ?? from, top, bottom), next);
  });
}

function moveCellsOnly(data: SpreadsheetData, layout: SheetLayout, builder: PatchBuilder, range: SpreadsheetRange, targets: ReadonlyMap<number, number>): void {
  const { top, left, bottom, right } = range;
  for (const [from, to] of targets) {
    for (let col = left; col <= right; col++) {
      const source = cellKey(layout, from, col);
      const target = cellKey(layout, to, col);
      const value = data.cells[source];
      const moved = isFormula(value)
        ? mapReferences(value, (reference, match) => {
            const old = resolveReference(reference, layout);
            return old ? keepIfSame(match, reference, referenceAfterSort(old, from, to, top, bottom), layout) : match;
          })
        : value;
      builder.setCell(target, moved);
      for (const property of FORMAT_PROPERTIES) builder.setFormat(property, target, data.formats[property]?.[source]);
    }
  }
}

/**
 * Where a reference points after sorting, for a formula that moved from one row to another. References within its row
 * move along. Others keep their position, like ranges over the sorted rows and references from outside.
 */
function referenceAfterSort(reference: ResolvedReference, from: number, to: number, top: number, bottom: number): ResolvedReference {
  const isInBlock = reference.top >= top && reference.bottom <= bottom && reference.kind !== 'columns';
  const isWholeBlock = reference.top === top && reference.bottom === bottom && top !== bottom;
  return isInBlock && !isWholeBlock ? shiftReference(reference, to - from, 0) : reference;
}

function compare(a: SpreadsheetResult, b: SpreadsheetResult, descending: boolean, collator: Intl.Collator): number {
  const rank = (value: SpreadsheetResult) => {
    if (value === null || value === '') return 4;
    return typeof value === 'number' ? 0 : typeof value === 'string' ? 1 : typeof value === 'boolean' ? 2 : 3;
  };
  const rankA = rank(a);
  const rankB = rank(b);
  // Empty cells stay at the end in both directions.
  if (rankA === 4 || rankB === 4) return rankA - rankB;
  const order = rankA !== rankB ? rankA - rankB : typeof a === 'string' && typeof b === 'string' ? collator.compare(a, b) : Number(a) - Number(b) || 0;
  return descending ? -order : order;
}

// ── Formats ──

/** Sets formats of a range. `null` removes a property. Whole columns and rows are stored as one entry each. */
export function formatRange(data: SpreadsheetData, range: SpreadsheetRange, change: SpreadsheetFormatChange): SpreadsheetPatch {
  const layout = getLayout(data);
  const builder = new PatchBuilder(data);
  for (const property of FORMAT_PROPERTIES) {
    const value = change[property];
    if (value !== undefined) setProperty(data, layout, builder, range, property, value || undefined);
  }
  return builder.build();
}

/** Draws lines in a range, or removes all of them. */
export function setBorders(data: SpreadsheetData, range: SpreadsheetRange, lines: SpreadsheetBorders): SpreadsheetPatch {
  if (lines === 'all') return formatRange(data, range, { border: 'trbl' });
  const layout = getLayout(data);
  const builder = new PatchBuilder(data);
  const sides = new Map<string, { row: number; col: number; sides: string }>();
  const mark = (row: number, col: number, side: string) => {
    if (row < 0 || col < 0 || row >= layout.rows.length || col >= layout.cols.length) return;
    const key = cellKey(layout, row, col);
    sides.set(key, { row, col, sides: (sides.get(key)?.sides ?? '') + side });
  };
  const { top, left, bottom, right } = range;
  // A line between two cells can belong to either, so removing it has to clear both.
  const outside = lines === 'none' ? 1 : 0;
  const [topSide, rightSide, bottomSide, leftSide] = lines === 'none' ? ['b', 'l', 't', 'r'] : ['t', 'r', 'b', 'l'];
  checkCount(2 * (bottom - top + right - left + 2));
  for (let col = left; col <= right; col++) {
    if (lines !== 'bottom') mark(top - outside, col, topSide);
    if (lines !== 'top') mark(bottom + outside, col, bottomSide);
  }
  const hasSides = lines === 'outline' || lines === 'none';
  for (let row = top; hasSides && row <= bottom; row++) {
    mark(row, left - outside, leftSide);
    mark(row, right + outside, rightSide);
  }
  if (lines === 'none') setProperty(data, layout, builder, range, 'border', undefined);
  for (const { row, col, sides: marked } of sides.values()) {
    const current = getFormat(data, layout, row, col).border ?? '';
    const next = [...'trbl'].filter(side => (lines === 'none' ? current.includes(side) && !marked.includes(side) : current.includes(side) || marked.includes(side))).join('');
    if (next !== current) setProperty(data, layout, builder, { top: row, left: col, bottom: row, right: col }, 'border', next || undefined);
  }
  return builder.build();
}

function setProperty<P extends keyof SpreadsheetFormat>(
  data: SpreadsheetData,
  layout: SheetLayout,
  builder: PatchBuilder,
  range: SpreadsheetRange,
  property: P,
  value: SpreadsheetFormat[P] | undefined,
): void {
  const { rows, cols } = layout;
  const stored = data.formats[property] ?? {};
  const isFullHeight = range.top === 0 && range.bottom === rows.length - 1;
  const isFullWidth = range.left === 0 && range.right === cols.length - 1;
  if (!isFullHeight && !isFullWidth) {
    checkCount((range.bottom - range.top + 1) * (range.right - range.left + 1));
    for (let row = range.top; row <= range.bottom; row++) {
      for (let col = range.left; col <= range.right; col++) {
        const inherited = stored[`${rows.ids[row]}:`] ?? stored[`:${cols.ids[col]}`];
        setOver(inherited, cellKey(layout, row, col));
      }
    }
    return;
  }
  // The cells follow their row or column again.
  for (const key of Object.keys(stored)) {
    const [row, col] = key.split(':');
    const isRowInside = row === '' || isBetween(rows.indexOf(row), range.top, range.bottom);
    const isColInside = col === '' || isBetween(cols.indexOf(col), range.left, range.right);
    const isWholeRow = col === '';
    if (row !== '' && isRowInside && isColInside && (!isWholeRow || isFullWidth)) builder.setFormat(property, key, undefined);
  }
  if (isFullHeight) {
    const colIds = cols.ids.slice(range.left, range.right + 1);
    for (const id of colIds) builder.setFormat(property, `:${id}`, value);
    if (isFullWidth) return;
    // A row's own format would win over the column's.
    for (const key of Object.keys(stored)) {
      if (key.endsWith(':') && stored[key] !== value) for (const id of colIds) setOver(stored[key], key + id);
    }
    return;
  }
  const isColumnFormatted = Object.keys(stored).some(key => key.startsWith(':'));
  for (const row of rows.ids.slice(range.top, range.bottom + 1)) {
    builder.setFormat(property, `${row}:`, value ?? (isColumnFormatted ? FORMAT_DEFAULTS[property] : undefined));
  }

  /** Stores a value only where it differs from what the cell would inherit. */
  function setOver(inherited: unknown, key: string): void {
    if ((inherited || undefined) === value) builder.setFormat(property, key, undefined);
    else builder.setFormat(property, key, value ?? FORMAT_DEFAULTS[property]);
  }
}

// ── Copying, moving and filling ──

/** Takes a copy of a range for {@link pasteClip}. Whole rows and columns are cut off where the sheet is empty. */
export function copyRange(data: SpreadsheetData, range: SpreadsheetRange): SpreadsheetClip {
  const layout = getLayout(data);
  const used = getUsedRange(data) ?? { bottom: 0, right: 0 };
  const isFullHeight = range.top === 0 && range.bottom === layout.rows.length - 1;
  const isFullWidth = range.left === 0 && range.right === layout.cols.length - 1;
  const bottom = isFullHeight ? used.bottom : range.bottom;
  const right = isFullWidth ? used.right : range.right;
  checkCount((bottom - range.top + 1) * (right - range.left + 1));
  const rows = layout.rows.ids.slice(range.top, bottom + 1);
  const cols = layout.cols.ids.slice(range.left, right + 1);
  return {
    rows,
    cols,
    cells: rows.map(row => cols.map(col => data.cells[`${row}:${col}`])),
    formats: rows.map((_, i) => cols.map((_col, j) => getFormat(data, layout, range.top + i, range.left + j))),
  };
}

/**
 * Pastes copied cells. A target that is a multiple of the copy is filled with repetitions, otherwise the copy goes to
 * the target's upper left corner once.
 */
export function pasteClip(data: SpreadsheetData, clip: SpreadsheetClip, target: SpreadsheetRange): SpreadsheetPatch {
  const layout = getLayout(data);
  const height = clip.rows.length;
  const width = clip.cols.length;
  const targetHeight = target.bottom - target.top + 1;
  const targetWidth = target.right - target.left + 1;
  const isMultiple = targetHeight % height === 0 && targetWidth % width === 0;
  const rows = isMultiple ? targetHeight : height;
  const cols = isMultiple ? targetWidth : width;
  checkFits(layout, target.top, target.left, rows, cols);
  checkCount(rows * cols);
  const builder = new PatchBuilder(data);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const row = target.top + i;
      const col = target.left + j;
      const value = clip.cells[i % height][j % width];
      let pasted = value;
      if (isFormula(value)) {
        // The copied row may be somewhere else by now, or gone.
        const fromRow = layout.rows.indexOf(clip.rows[i % height]);
        const fromCol = layout.cols.indexOf(clip.cols[j % width]);
        pasted = fromRow === undefined || fromCol === undefined ? brokenCopy(value) : shiftFormula(value, row - fromRow, col - fromCol, layout);
      }
      builder.setCell(cellKey(layout, row, col), pasted);
      pasteFormat(data, layout, builder, row, col, clip.formats[i % height][j % width]);
    }
  }
  return builder.build();
}

/** Without the cell it was copied from, a formula's relative references have no direction. Only those with `$` are left. */
function brokenCopy(value: string): string {
  return mapReferences(value, ({ start, end }, match) => {
    const isFixed = [start, end ?? start].every(({ row, col, rowFixed, colFixed }) => (rowFixed || !row) && (colFixed || !col));
    return isFixed ? match : BROKEN_REFERENCE;
  });
}

function pasteFormat(data: SpreadsheetData, layout: SheetLayout, builder: PatchBuilder, row: number, col: number, format: Partial<SpreadsheetFormat>): void {
  for (const property of FORMAT_PROPERTIES) {
    setProperty(data, layout, builder, { top: row, left: col, bottom: row, right: col }, property, format[property]);
  }
}

/** Moves cells, as cutting and pasting does. References to them follow, from anywhere in the sheet. */
export function moveRange(data: SpreadsheetData, source: SpreadsheetRange, row: number, col: number): SpreadsheetPatch {
  const layout = getLayout(data);
  // All of it has to fit, even what is empty. Otherwise references to whole columns couldn't follow.
  checkFits(layout, row, col, source.bottom - source.top + 1, source.right - source.left + 1);
  const clip = copyRange(data, source);
  const height = clip.rows.length;
  const width = clip.cols.length;
  const down = row - source.top;
  const across = col - source.left;
  const builder = new PatchBuilder(data);
  const follow = (reference: Reference, match: string): string => {
    const old = resolveReference(reference, layout);
    if (!old) return match;
    const isMoved = old.top >= source.top && old.bottom <= source.bottom && old.left >= source.left && old.right <= source.right;
    if (!isMoved) return match;
    return storeReference({ ...old, top: old.top + down, bottom: old.bottom + down, left: old.left + across, right: old.right + across }, layout);
  };
  rewriteFormulas(data, builder, follow);
  for (let i = 0; i < height; i++) {
    for (let j = 0; j < width; j++) {
      builder.setCell(cellKey(layout, source.top + i, source.left + j), undefined);
      pasteFormat(data, layout, builder, source.top + i, source.left + j, {});
    }
  }
  clip.cells.forEach((line, i) =>
    line.forEach((value, j) => {
      builder.setCell(cellKey(layout, row + i, col + j), isFormula(value) ? mapReferences(value, follow) : value);
      pasteFormat(data, layout, builder, row + i, col + j, clip.formats[i][j]);
    }),
  );
  return builder.build();
}

/**
 * Continues a range into the cells next to it, as dragging the fill handle does. `target` has to touch `source` on one
 * side and be as wide or as high. Evenly spaced numbers, dates and numbered texts go on, everything else repeats.
 */
export function fillRange(data: SpreadsheetData, source: SpreadsheetRange, target: SpreadsheetRange): SpreadsheetPatch {
  const layout = getLayout(data);
  const isVertical = target.left === source.left && target.right === source.right;
  const isBackwards = isVertical ? target.top < source.top : target.left < source.left;
  const length = isVertical ? source.bottom - source.top + 1 : source.right - source.left + 1;
  const count = isVertical ? target.bottom - target.top + 1 : target.right - target.left + 1;
  const lines = isVertical ? source.right - source.left + 1 : source.bottom - source.top + 1;
  checkCount(count * lines);
  const builder = new PatchBuilder(data);
  for (let line = 0; line < lines; line++) {
    const at = (i: number): [number, number] => (isVertical ? [source.top + i, source.left + line] : [source.top + line, source.left + i]);
    const values = Array.from({ length }, (_, i) => data.cells[cellKey(layout, ...at(i))]);
    const isDate = /^date/.test(getFormat(data, layout, ...at(0)).number ?? '');
    const series = findSeries(values, isDate);
    for (let n = 0; n < count; n++) {
      const i = isBackwards ? -1 - n : length + n;
      const from = ((i % length) + length) % length;
      const [row, col] = at(i);
      const [fromRow, fromCol] = at(from);
      const value = values[from];
      const filled = series ? series(i) : isFormula(value) ? shiftFormula(value, row - fromRow, col - fromCol, layout) : value;
      builder.setCell(cellKey(layout, row, col), filled);
      pasteFormat(data, layout, builder, row, col, getFormat(data, layout, fromRow, fromCol));
    }
  }
  return builder.build();
}

/** The rule behind some values, or `undefined` if they just repeat. */
function findSeries(values: readonly (SpreadsheetValue | undefined)[], isDate: boolean): ((index: number) => SpreadsheetValue) | undefined {
  if (values.every((value): value is number => typeof value === 'number')) {
    const step = stepOf(values) ?? (values.length === 1 && isDate ? 1 : undefined);
    // Without the rounding, 0.1, 0.2 goes on with 0.30000000000000004.
    return step === undefined ? undefined : index => Number((values[0] + step * index).toPrecision(15));
  }
  const parts = values.map(value => (typeof value === 'string' && !isFormula(value) ? /^(.*?)(\d{1,9})$/s.exec(value) : null));
  if (!parts.every((part): part is RegExpExecArray => part !== null && part[1] === parts[0]?.[1])) return undefined;
  const numbers = parts.map(part => Number(part[2]));
  const step = stepOf(numbers) ?? (values.length === 1 ? 1 : undefined);
  const digits = parts[0][2].startsWith('0') ? parts[0][2].length : 0;
  return step === undefined ? undefined : index => parts[0][1] + String(Math.abs(numbers[0] + step * index)).padStart(digits, '0');
}

/** The distance between the values if it is always the same. */
function stepOf(values: readonly number[]): number | undefined {
  if (values.length < 2) return undefined;
  const step = values[1] - values[0];
  const tolerance = Math.max(...values.map(Math.abs)) * 1e-12;
  return values.every((value, i) => Math.abs(value - values[0] - step * i) <= tolerance) ? step : undefined;
}

// ── Helpers ──

/** Passes every reference of every formula through `replace` and writes the formulas that change. */
function rewriteFormulas(data: SpreadsheetData, builder: PatchBuilder, replace: (reference: Reference, match: string, key: string) => string): void {
  for (const key of Object.keys(data.cells)) {
    const value = data.cells[key];
    if (!isFormula(value) || !value.includes('{')) continue;
    const next = mapReferences(value, (reference, match) => replace(reference, match, key));
    if (next !== value) builder.setCell(key, next);
  }
}

/** Keeps a stored reference that already points to the right place, because a rewritten formula can undo someone's edit. */
function keepIfSame(match: string, reference: Reference, wanted: ResolvedReference, layout: SheetLayout): string {
  const now = resolveReference(reference, layout);
  const isSame = now && now.top === wanted.top && now.left === wanted.left && now.bottom === wanted.bottom && now.right === wanted.right;
  return isSame ? match : storeReference(wanted, layout);
}

/** Random, and never a number: those are the rows and columns that exist by default. */
function newLineId(random: () => number): string {
  let id = 'x';
  while (id.length < 10) id += Math.floor(random() * 36).toString(36);
  return id;
}

function splitKey(key: string, axis: SheetAxisName): [line: string, other: string] {
  const colon = key.indexOf(':');
  const row = key.slice(0, colon);
  const col = key.slice(colon + 1);
  return axis === 'rows' ? [row, col] : [col, row];
}

function joinKey(line: string, other: string, axis: SheetAxisName): string {
  return axis === 'rows' ? `${line}:${other}` : `${other}:${line}`;
}

function isInside(position: { row: number; col: number } | undefined, { top, left, bottom, right }: SpreadsheetRange): boolean {
  return position !== undefined && position.row >= top && position.row <= bottom && position.col >= left && position.col <= right;
}

function isBetween(value: number | undefined, start: number, end: number): boolean {
  return value !== undefined && value >= start && value <= end;
}

function nameOf(axis: SheetAxisName): string {
  return axis === 'rows' ? 'rows' : 'columns';
}

function checkLines(data: SpreadsheetData, axis: SheetAxisName, from: number, count: number): void {
  const { length } = getLayout(data)[axis];
  if (!Number.isInteger(from) || !Number.isInteger(count) || from < 0 || count < 1 || from + count > length) {
    throw new SpreadsheetError('range', `There are no ${count} ${nameOf(axis)} from ${from + 1} on, the sheet has ${length}.`);
  }
}

function checkFits({ rows, cols }: SheetLayout, row: number, col: number, height: number, width: number): void {
  if (row < 0 || col < 0 || row + height > rows.length || col + width > cols.length) {
    throw new SpreadsheetError('limit', `${height} rows and ${width} columns don't fit at ${cellName(row, col)}. The sheet ends at ${cellName(rows.length - 1, cols.length - 1)}.`);
  }
}

function checkCount(count: number): void {
  if (count > MAX_CELLS) throw new SpreadsheetError('limit', `At most ${MAX_CELLS} cells can be changed at once, these are ${count}.`);
}
