import { CELL_PADDING, DEFAULT_COLUMN_WIDTH, DEFAULT_ROW_HEIGHT } from '../column-width';
import { getLayout } from '../layout';
import type { SheetResults } from '../results';
import type { SpreadsheetData } from '../types';
import { AxisGeometry } from './axis-geometry';
import { wrapText } from './wrap-text';

export const LINE_HEIGHT = 18;
/** Above and below the text of a cell, and the line below it. */
const ROW_PADDING = DEFAULT_ROW_HEIGHT - LINE_HEIGHT;
const MAX_AUTO_HEIGHT = 400;

export interface SheetGeometry {
  readonly rows: AxisGeometry;
  readonly cols: AxisGeometry;
}

/** The sizes of the first `rowCount` rows and `colCount` columns. Rows without a height of their own fit their text. */
export function createGeometry(data: SpreadsheetData, results: SheetResults, rowCount: number, colCount: number): SheetGeometry {
  const layout = getLayout(data);
  const heights = getAutoHeights(data, results);
  return {
    rows: new AxisGeometry(layout.rows.ids.slice(0, rowCount), (id, row) => data.heights[id] ?? heights.get(row) ?? DEFAULT_ROW_HEIGHT),
    cols: new AxisGeometry(layout.cols.ids.slice(0, colCount), id => data.widths[id] ?? DEFAULT_COLUMN_WIDTH),
  };
}

/** The heights of rows with wrapped texts or texts of several lines, by position. */
function getAutoHeights(data: SpreadsheetData, results: SheetResults): Map<number, number> {
  const { rows, cols } = getLayout(data);
  const { wrap, bold, italic } = data.formats;
  const heights = new Map<number, number>();
  const isWrapUsed = Object.keys(wrap).length > 0;
  for (const key of Object.keys(data.cells)) {
    const value = data.cells[key];
    if (typeof value !== 'string' || (!isWrapUsed && !value.includes('\n'))) continue;
    const colon = key.indexOf(':');
    const [rowId, colId] = [key.slice(0, colon), key.slice(colon + 1)];
    const isSet = (map: { readonly [key: string]: boolean }) => map[key] ?? map[`${rowId}:`] ?? map[`:${colId}`] ?? false;
    const isWrapped = isSet(wrap);
    if (!isWrapped && !value.includes('\n')) continue;
    const row = rows.indexOf(rowId);
    const col = cols.indexOf(colId);
    if (row === undefined || col === undefined || data.heights[rowId] !== undefined) continue;
    const text = results.at(row, col);
    if (typeof text !== 'string') continue;
    const width = isWrapped ? (data.widths[colId] ?? DEFAULT_COLUMN_WIDTH) - 2 * CELL_PADDING - 1 : Infinity;
    const height = wrapText(text, width, { bold: isSet(bold), italic: isSet(italic) }).length * LINE_HEIGHT + ROW_PADDING;
    heights.set(row, Math.min(Math.max(height, heights.get(row) ?? 0), MAX_AUTO_HEIGHT));
  }
  return heights;
}
