import { columnIndex, columnName } from './address';
import type { SheetAxis, SheetLayout } from './layout';
import type { SpreadsheetRange } from './types';

/*
 * Formulas are stored with the ids of their rows and columns, so that they stay right when someone else inserts, moves
 * or deletes rows at the same time:
 *
 *   =B2*2            ={2:2}*2
 *   =$B2             ={2:$2}
 *   =SUM(B2:B9)      =SUM({2:2~9:2})
 *   =SUM(B:C)        =SUM({:2~:3})
 *   =SUM(2:3)        =SUM({2:~3:})
 *
 * References outside the sheet stay as they were typed.
 */

const QUOTED = `"(?:[^"]|"")*"|'(?:[^']|'')*'`;
const CELL = String.raw`(\$?)([A-Z]{1,3})(\$?)([1-9]\d{0,6})`;
const COLUMNS = String.raw`(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})`;
const ROWS = String.raw`(\$?)([1-9]\d{0,6}):(\$?)([1-9]\d{0,6})`;
const TYPED = new RegExp(String.raw`${QUOTED}|(?<![\p{L}\d_.$])(?:${CELL}(?::${CELL})?|${COLUMNS}|${ROWS})(?![\p{L}\d_(.$])`, 'giu');

const ID_END = String.raw`(\$?)([a-z0-9]*):(\$?)([a-z0-9]*)`;
const STORED = new RegExp(String.raw`${QUOTED}|\{${ID_END}(?:~${ID_END})?\}`, 'g');
/** A typed brace that could be taken for the start of a stored reference. */
const LOOKS_STORED = new RegExp(String.raw`${QUOTED}|\{(?=[^{}"]*:)`, 'g');

/** One end of a reference. Whole columns have no row and whole rows no column. */
interface ReferenceEnd {
  readonly row: string;
  readonly col: string;
  readonly rowFixed: boolean;
  readonly colFixed: boolean;
}

export interface Reference {
  readonly start: ReferenceEnd;
  /** Only ranges have one. */
  readonly end?: ReferenceEnd;
}

/** A reference by position, as people see it. */
export interface ResolvedReference extends SpreadsheetRange {
  /** What has a `$`, for the upper left and the lower right end. */
  readonly fixed: { readonly top: boolean; readonly left: boolean; readonly bottom: boolean; readonly right: boolean };
  readonly kind: 'cell' | 'range' | 'columns' | 'rows';
}

/** A reference in a formula that someone is typing. */
export interface TypedReference {
  /** The first character and the one after the last. */
  readonly start: number;
  readonly end: number;
  readonly reference: ResolvedReference;
}

export const BROKEN_REFERENCE = '#REF!';

export function isFormula(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('=');
}

/** Turns a formula as people write it into the stored form. */
export function encodeFormula(text: string, layout: SheetLayout): string {
  const { rows, cols } = layout;
  const safe = text.replace(LOOKS_STORED, match => (match === '{' ? '{ ' : match));
  return safe.replace(TYPED, (match, ...groups: (string | undefined)[]) => {
    const [colFix, col, rowFix, row, endColFix, endCol, endRowFix, endRow] = groups;
    if (col !== undefined && row !== undefined) {
      const top = Number(row) - 1;
      const left = columnIndex(col);
      if (endCol === undefined || endRow === undefined) {
        return encodeCells({ top, left, bottom: top, right: left }, 'cell', [colFix, rowFix]) ?? match;
      }
      return encodeCells(
        { top, left, bottom: Number(endRow) - 1, right: columnIndex(endCol) },
        'range',
        [colFix, rowFix, endColFix, endRowFix],
      ) ?? match;
    }
    const [firstColFix, firstCol, lastColFix, lastCol, firstRowFix, firstRow, lastRowFix, lastRow] = groups.slice(8);
    if (firstCol !== undefined && lastCol !== undefined) {
      const range = clamp(columnIndex(firstCol), columnIndex(lastCol), cols);
      return range ? `{:${firstColFix}${range[0]}~:${lastColFix}${range[1]}}` : match;
    }
    if (firstRow !== undefined && lastRow !== undefined) {
      const range = clamp(Number(firstRow) - 1, Number(lastRow) - 1, rows);
      return range ? `{${firstRowFix}${range[0]}:~${lastRowFix}${range[1]}:}` : match;
    }
    return match;
  });

  function encodeCells(range: SpreadsheetRange, kind: 'cell' | 'range', fixes: (string | undefined)[]): string | undefined {
    const [colFix = '', rowFix = '', endColFix = '', endRowFix = ''] = fixes;
    const row = clamp(range.top, range.bottom, rows);
    const col = clamp(range.left, range.right, cols);
    if (!row || !col || (kind === 'cell' && (range.top >= rows.length || range.left >= cols.length))) return undefined;
    const start = `${rowFix}${row[0]}:${colFix}${col[0]}`;
    return kind === 'cell' ? `{${start}}` : `{${start}~${endRowFix}${row[1]}:${endColFix}${col[1]}}`;
  }
}

/** The references in a formula as it was typed, with their places in the text. Leaves out those outside the sheet. */
export function findReferences(text: string, { rows, cols }: SheetLayout): TypedReference[] {
  return [...text.matchAll(TYPED)].flatMap(match => {
    const [, colFix, col, rowFix, row, endColFix, endCol, endRowFix, endRow, firstColFix, firstCol, lastColFix, lastCol, firstRowFix, firstRow, lastRowFix, lastRow] = match;
    const lastRowIndex = rows.length - 1;
    const lastColIndex = cols.length - 1;
    const kind = col ? (endCol ? 'range' : 'cell') : firstCol ? 'columns' : firstRow ? 'rows' : undefined;
    if (!kind) return [];
    const reference = sortEnds(
      {
        top: kind === 'columns' ? 0 : Number(row ?? firstRow) - 1,
        bottom: kind === 'columns' ? lastRowIndex : Number(endRow ?? lastRow ?? row) - 1,
        left: kind === 'rows' ? 0 : columnIndex(col ?? firstCol),
        right: kind === 'rows' ? lastColIndex : columnIndex(endCol ?? lastCol ?? col),
      },
      {
        top: !!(rowFix || firstRowFix),
        bottom: !!(endRow ? endRowFix : rowFix || lastRowFix),
        left: !!(colFix || firstColFix),
        right: !!(endCol ? endColFix : colFix || lastColFix),
      },
      kind,
    );
    if (reference.top > lastRowIndex || reference.left > lastColIndex) return [];
    return [
      {
        start: match.index,
        end: match.index + match[0].length,
        reference: { ...reference, bottom: Math.min(reference.bottom, lastRowIndex), right: Math.min(reference.right, lastColIndex) },
      },
    ];
  });
}

/** Turns a stored formula into the form people write. References to deleted cells become `#REF!`. */
export function decodeFormula(stored: string, layout: SheetLayout): string {
  return mapReferences(stored, reference => {
    const resolved = resolveReference(reference, layout);
    return resolved ? referenceName(resolved) : BROKEN_REFERENCE;
  });
}

/** Replaces the references of a stored formula. */
export function mapReferences(stored: string, replace: (reference: Reference, match: string) => string): string {
  return stored.replace(STORED, (match, ...groups: (string | undefined)[]) => {
    const [rowFix, row, colFix, col, endRowFix, endRow, endColFix, endCol] = groups;
    if (row === undefined || col === undefined) return match;
    const start = { row, col, rowFixed: !!rowFix, colFixed: !!colFix };
    const end = endRow === undefined || endCol === undefined ? undefined : { row: endRow, col: endCol, rowFixed: !!endRowFix, colFixed: !!endColFix };
    return replace({ start, end }, match);
  });
}

/** Where a reference points now, or `undefined` if that is deleted. */
export function resolveReference({ start, end }: Reference, { rows, cols }: SheetLayout): ResolvedReference | undefined {
  if (!end) {
    const row = rows.indexOf(start.row);
    const col = cols.indexOf(start.col);
    if (row === undefined || col === undefined) return undefined;
    const fixed = { top: start.rowFixed, left: start.colFixed, bottom: start.rowFixed, right: start.colFixed };
    return { top: row, left: col, bottom: row, right: col, fixed, kind: 'cell' };
  }
  const kind = !start.row && !end.row ? 'columns' : !start.col && !end.col ? 'rows' : 'range';
  const row = kind === 'columns' ? { start: 0, end: rows.length - 1, swapped: false } : rows.span(start.row, end.row);
  const col = kind === 'rows' ? { start: 0, end: cols.length - 1, swapped: false } : cols.span(start.col, end.col);
  if (!row || !col) return undefined;
  const [first, last] = row.swapped ? [end, start] : [start, end];
  const [left, right] = col.swapped ? [end, start] : [start, end];
  const fixed = { top: first.rowFixed, left: left.colFixed, bottom: last.rowFixed, right: right.colFixed };
  return { top: row.start, left: col.start, bottom: row.end, right: col.end, fixed, kind };
}

/** A reference in the form people write, e.g. `$B$2:C9`. */
export function referenceName({ top, left, bottom, right, fixed, kind }: ResolvedReference): string {
  const col = (index: number, isFixed: boolean) => (isFixed ? '$' : '') + columnName(index);
  const row = (index: number, isFixed: boolean) => `${isFixed ? '$' : ''}${index + 1}`;
  if (kind === 'cell') return col(left, fixed.left) + row(top, fixed.top);
  if (kind === 'columns') return `${col(left, fixed.left)}:${col(right, fixed.right)}`;
  if (kind === 'rows') return `${row(top, fixed.top)}:${row(bottom, fixed.bottom)}`;
  return `${col(left, fixed.left)}${row(top, fixed.top)}:${col(right, fixed.right)}${row(bottom, fixed.bottom)}`;
}

/** The stored form of a reference by position, or `#REF!` if it lies outside the sheet. */
export function storeReference({ top, left, bottom, right, fixed, kind }: ResolvedReference, { rows, cols }: SheetLayout): string {
  if (top < 0 || left < 0 || bottom >= rows.length || right >= cols.length) return BROKEN_REFERENCE;
  const end = (row: number, col: number, rowFixed: boolean, colFixed: boolean) =>
    `${kind === 'columns' ? '' : (rowFixed ? '$' : '') + rows.ids[row]}:${kind === 'rows' ? '' : (colFixed ? '$' : '') + cols.ids[col]}`;
  const start = end(top, left, fixed.top, fixed.left);
  return kind === 'cell' ? `{${start}}` : `{${start}~${end(bottom, right, fixed.bottom, fixed.right)}}`;
}

/** Moves the references without a `$`, as when a formula is copied `rows` down and `cols` to the right. */
export function shiftFormula(stored: string, rows: number, cols: number, from: SheetLayout, to: SheetLayout = from): string {
  return mapReferences(stored, reference => {
    const resolved = resolveReference(reference, from);
    return resolved ? storeReference(shiftReference(resolved, rows, cols), to) : BROKEN_REFERENCE;
  });
}

export function shiftReference(reference: ResolvedReference, rows: number, cols: number): ResolvedReference {
  const { fixed, kind } = reference;
  const top = reference.top + (fixed.top || kind === 'columns' ? 0 : rows);
  const bottom = reference.bottom + (fixed.bottom || kind === 'columns' ? 0 : rows);
  const left = reference.left + (fixed.left || kind === 'rows' ? 0 : cols);
  const right = reference.right + (fixed.right || kind === 'rows' ? 0 : cols);
  // `B$5:B2` copied downwards: the ends may have passed each other.
  return sortEnds({ top, left, bottom, right }, fixed, kind);
}

/** Puts the upper left end first. Each end keeps its `$`. */
function sortEnds({ top, left, bottom, right }: SpreadsheetRange, fixed: ResolvedReference['fixed'], kind: ResolvedReference['kind']): ResolvedReference {
  const isFlipped = top > bottom;
  const isMirrored = left > right;
  return {
    top: isFlipped ? bottom : top,
    bottom: isFlipped ? top : bottom,
    left: isMirrored ? right : left,
    right: isMirrored ? left : right,
    fixed: {
      top: isFlipped ? fixed.bottom : fixed.top,
      bottom: isFlipped ? fixed.top : fixed.bottom,
      left: isMirrored ? fixed.right : fixed.left,
      right: isMirrored ? fixed.left : fixed.right,
    },
    kind,
  };
}

/** The ids at two positions in either order. The further one may lie beyond the end of the sheet. */
function clamp(a: number, b: number, axis: SheetAxis): [string, string] | undefined {
  if (Math.min(a, b) >= axis.length) return undefined;
  return [axis.ids[Math.min(a, axis.length - 1)], axis.ids[Math.min(b, axis.length - 1)]];
}
