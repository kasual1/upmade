import { getCellText } from './cell-text';
import { getFormat } from './formats';
import { cellPosition, getLayout } from './layout';
import type { SheetResults } from './results';
import { getTextWidth } from './text-width';
import type { SpreadsheetData } from './types';

export const DEFAULT_COLUMN_WIDTH = 96;
export const DEFAULT_ROW_HEIGHT = 24;
/** On each side of a cell's text. */
export const CELL_PADDING = 6;
const MIN_AUTO_WIDTH = 32;
const MAX_AUTO_WIDTH = 480;

/** The widths with which everything in some columns fits, by position. Empty columns get the default width. */
export function getAutoWidths(data: SpreadsheetData, results: SheetResults, from: number, count: number, locale: string): number[] {
  const layout = getLayout(data);
  const widths = new Array<number>(count).fill(0);
  for (const key of Object.keys(data.cells)) {
    const position = cellPosition(layout, key);
    if (!position || position.col < from || position.col >= from + count) continue;
    const format = getFormat(data, layout, position.row, position.col);
    const shown = getCellText(results.at(position.row, position.col), format.number, locale);
    for (const line of shown?.text.split('\n') ?? []) {
      widths[position.col - from] = Math.max(widths[position.col - from], getTextWidth(line, format));
    }
  }
  return widths.map(width => (width === 0 ? DEFAULT_COLUMN_WIDTH : Math.min(Math.max(Math.ceil(width) + 2 * CELL_PADDING + 3, MIN_AUTO_WIDTH), MAX_AUTO_WIDTH)));
}
