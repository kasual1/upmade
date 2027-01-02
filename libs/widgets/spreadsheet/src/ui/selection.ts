import type { SheetAxis, SheetLayout } from '../layout';
import type { SpreadsheetRange } from '../types';

export interface Cell {
  readonly row: number;
  readonly col: number;
}

/** What is selected. Whole rows and columns stay whole when the sheet grows. */
export interface Selection {
  /** The cell that gets what is typed. Always inside the range. */
  readonly active: Cell;
  /** The corner that stays and the one that moves while extending. */
  readonly anchor: Cell;
  readonly focus: Cell;
  readonly kind: 'cells' | 'rows' | 'cols' | 'all';
  /** The column where the person began to go right with Tab. Enter returns to it in the next row. */
  readonly tabStart?: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export function selectCell(row: number, col: number): Selection {
  const cell = { row, col };
  return { active: cell, anchor: cell, focus: cell, kind: 'cells' };
}

export function selectRange({ top, left, bottom, right }: SpreadsheetRange): Selection {
  const anchor = { row: top, col: left };
  return { active: anchor, anchor, focus: { row: bottom, col: right }, kind: 'cells' };
}

/** Selects whole rows or columns between two positions. `active` is the first cell in view. */
export function selectLines(kind: 'rows' | 'cols', from: number, to: number, other = 0): Selection {
  const at = (line: number): Cell => (kind === 'rows' ? { row: line, col: other } : { row: other, col: line });
  return { active: at(from), anchor: at(from), focus: at(to), kind };
}

export function selectAll(active: Cell): Selection {
  return { active, anchor: active, focus: active, kind: 'all' };
}

export function getRange({ anchor, focus, kind }: Selection, { rows, cols }: SheetLayout): SpreadsheetRange {
  const isFullWidth = kind === 'rows' || kind === 'all';
  const isFullHeight = kind === 'cols' || kind === 'all';
  return {
    top: isFullHeight ? 0 : Math.min(anchor.row, focus.row),
    bottom: isFullHeight ? rows.length - 1 : Math.max(anchor.row, focus.row),
    left: isFullWidth ? 0 : Math.min(anchor.col, focus.col),
    right: isFullWidth ? cols.length - 1 : Math.max(anchor.col, focus.col),
  };
}

export function isSingleCell({ top, left, bottom, right }: SpreadsheetRange): boolean {
  return top === bottom && left === right;
}

export function contains({ top, left, bottom, right }: SpreadsheetRange, row: number, col: number): boolean {
  return row >= top && row <= bottom && col >= left && col <= right;
}

/** The next cell in a direction, or the same one at the edge of the sheet. */
export function step({ row, col }: Cell, direction: Direction, { rows, cols }: SheetLayout, count = 1): Cell {
  switch (direction) {
    case 'up':
      return { row: Math.max(0, row - count), col };
    case 'down':
      return { row: Math.min(rows.length - 1, row + count), col };
    case 'left':
      return { row, col: Math.max(0, col - count) };
    case 'right':
      return { row, col: Math.min(cols.length - 1, col + count) };
  }
}

/**
 * Where Ctrl and an arrow key lead: to the last filled cell of a block, or to the first one of the next block, or to the
 * edge of the sheet.
 */
export function jump(cell: Cell, direction: Direction, layout: SheetLayout, isFilled: (cell: Cell) => boolean): Cell {
  const isSame = (a: Cell, b: Cell) => a.row === b.row && a.col === b.col;
  let current = step(cell, direction, layout);
  if (isSame(current, cell)) return cell;
  const isInBlock = isFilled(cell) && isFilled(current);
  for (;;) {
    const next = step(current, direction, layout);
    if (isSame(next, current)) return current;
    if (isInBlock ? !isFilled(next) : isFilled(current)) return current;
    current = next;
  }
}

/** The next cell for Enter and Tab: inside a larger selection they go through all of its cells. */
export function cycle({ active, ...selection }: Selection, direction: Direction, layout: SheetLayout): Selection {
  const range = getRange(selection as Selection, layout);
  if (isSingleCell(range)) {
    const next = step(active, direction, layout);
    const { tabStart = active.col } = selection;
    return direction === 'left' || direction === 'right' ? { ...selectCell(next.row, next.col), tabStart } : selectCell(next.row, tabStart);
  }
  const height = range.bottom - range.top + 1;
  const width = range.right - range.left + 1;
  const isVertical = direction === 'up' || direction === 'down';
  const isForwards = direction === 'down' || direction === 'right';
  const [row, col] = [active.row - range.top, active.col - range.left];
  const index = (isVertical ? col * height + row : row * width + col) + (isForwards ? 1 : -1);
  const wrapped = (index + height * width) % (height * width);
  const next = isVertical ? { row: wrapped % height, col: Math.floor(wrapped / height) } : { row: Math.floor(wrapped / width), col: wrapped % width };
  return { ...selection, active: { row: range.top + next.row, col: range.left + next.col } };
}

/** Keeps the selection on its cells after rows or columns were inserted, deleted or moved. */
export function followLayout(selection: Selection, from: SheetLayout, to: SheetLayout): Selection {
  const follow = ({ row, col }: Cell): Cell => ({ row: followLine(row, from.rows, to.rows), col: followLine(col, from.cols, to.cols) });
  const active = follow(selection.active);
  const { tabStart } = selection;
  const next = {
    ...selection,
    active,
    anchor: follow(selection.anchor),
    focus: follow(selection.focus),
    ...(tabStart !== undefined && { tabStart: followLine(tabStart, from.cols, to.cols) }),
  };
  const [before, after] = [getRange(selection, from), getRange(next, to)];
  const grown = Math.abs(after.bottom - after.top - before.bottom + before.top);
  const widened = Math.abs(after.right - after.left - before.right + before.left);
  // Sorting and moving can tear a selection apart.
  const isTorn = !contains(after, active.row, active.col) || grown > Math.abs(to.rows.length - from.rows.length) || widened > Math.abs(to.cols.length - from.cols.length);
  return isTorn ? selectCell(active.row, active.col) : next;
}

function followLine(index: number, from: SheetAxis, to: SheetAxis): number {
  for (let i = Math.min(index, from.length - 1); i < from.length; i++) {
    const position = to.indexOf(from.ids[i]);
    if (position !== undefined) return position;
  }
  return Math.min(index, to.length - 1);
}
