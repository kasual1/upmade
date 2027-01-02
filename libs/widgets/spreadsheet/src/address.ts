import { SpreadsheetError } from './errors';
import type { SpreadsheetRange } from './types';

const ADDRESS = /^([A-Z]{1,3})([1-9]\d{0,6})$/i;
const COLUMN = /^[A-Z]{1,3}$/i;
const ROW = /^[1-9]\d{0,6}$/;

/** `0` is `A`, `26` is `AA`. */
export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** The position of a column letter, counted from 0. Upper and lower case mean the same. */
export function columnIndex(name: string): number {
  let index = 0;
  for (const letter of name.toUpperCase()) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

/** `(0, 1)` is `B1`. */
export function cellName(row: number, col: number): string {
  return columnName(col) + (row + 1);
}

/** Like `A1:C10`, or `A1` for a single cell. */
export function rangeName(range: SpreadsheetRange): string {
  const start = cellName(range.top, range.left);
  const end = cellName(range.bottom, range.right);
  return start === end ? start : `${start}:${end}`;
}

/**
 * Reads `B2`, `A1:C10`, `A:C` or `2:5` within a sheet of the given size. Whole columns and rows, and ranges that reach
 * further than the sheet, end where the sheet ends.
 */
export function parseRange(text: string, rows: number, cols: number): SpreadsheetRange {
  const ends = text.replace(/\$/g, '').trim().split(':').map(parseEnd);
  const [start, end = start] = ends;
  const isRange = ends.length === 1 ? start?.kind === 'cell' : ends.length === 2 && start !== undefined && start.kind === end?.kind;
  if (!isRange || !start || !end) {
    throw new SpreadsheetError('range', `"${text}" is not a range. Use the form "B2", "A1:C10", "A:C" or "2:5".`);
  }
  const top = Math.min(start.row ?? 0, end.row ?? 0);
  const left = Math.min(start.col ?? 0, end.col ?? 0);
  if (top >= rows || left >= cols) {
    throw new SpreadsheetError('range', `${text} is outside the sheet, which ends at ${cellName(rows - 1, cols - 1)}.`);
  }
  return {
    top,
    left,
    bottom: Math.min(Math.max(start.row ?? rows, end.row ?? rows), rows - 1),
    right: Math.min(Math.max(start.col ?? cols, end.col ?? cols), cols - 1),
  };
}

function parseEnd(text: string): { kind: 'cell' | 'col' | 'row'; row?: number; col?: number } | undefined {
  const address = ADDRESS.exec(text);
  if (address) return { kind: 'cell', row: Number(address[2]) - 1, col: columnIndex(address[1]) };
  if (COLUMN.test(text)) return { kind: 'col', col: columnIndex(text) };
  if (ROW.test(text)) return { kind: 'row', row: Number(text) - 1 };
  return undefined;
}
