import { round, type Rect } from './layout';
import type { LabelGrid, LabelSheet, LabelSheetInput } from './types';

const A4 = { pageWidth: 210, pageHeight: 297 };
const LETTER = { pageWidth: 215.9, pageHeight: 279.4 };

/** Label sheets by the name an agent uses. Products with the same layout, such as Avery 8160 and 5160, share one. */
export const LABEL_SHEETS = {
  'avery-l7159': { ...A4, columns: 3, rows: 8, width: 63.5, height: 33.87, left: 7.21, top: 13.02, gapX: 2.54, gapY: 0 },
  'avery-l7160': { ...A4, columns: 3, rows: 7, width: 63.5, height: 38.1, left: 7.21, top: 15.15, gapX: 2.54, gapY: 0 },
  'avery-l7161': { ...A4, columns: 3, rows: 6, width: 63.5, height: 46.56, left: 7.21, top: 8.82, gapX: 2.54, gapY: 0 },
  'avery-l7162': { ...A4, columns: 2, rows: 8, width: 99.06, height: 33.87, left: 4.67, top: 13.02, gapX: 2.54, gapY: 0 },
  'avery-l7163': { ...A4, columns: 2, rows: 7, width: 99.06, height: 38.1, left: 4.67, top: 15.15, gapX: 2.54, gapY: 0 },
  'avery-l7165': { ...A4, columns: 2, rows: 4, width: 99.06, height: 67.73, left: 4.67, top: 13.04, gapX: 2.54, gapY: 0 },
  'avery-l7173': { ...A4, columns: 2, rows: 5, width: 99.06, height: 57, left: 4.67, top: 6, gapX: 2.54, gapY: 0 },
  'avery-l7651': { ...A4, columns: 5, rows: 13, width: 38.1, height: 21.17, left: 4.67, top: 10.9, gapX: 2.54, gapY: 0 },
  'avery-l4737': { ...A4, columns: 3, rows: 9, width: 63.5, height: 29.63, left: 7.21, top: 15.15, gapX: 2.54, gapY: 0 },
  'avery-3474': { ...A4, columns: 3, rows: 8, width: 70, height: 37.125, left: 0, top: 0, gapX: 0, gapY: 0 },
  'avery-3475': { ...A4, columns: 3, rows: 8, width: 70, height: 36, left: 0, top: 4.5, gapX: 0, gapY: 0 },
  'avery-5160': { ...LETTER, columns: 3, rows: 10, width: 66.68, height: 25.4, left: 4.76, top: 12.7, gapX: 3.17, gapY: 0 },
  'avery-5161': { ...LETTER, columns: 2, rows: 10, width: 101.6, height: 25.4, left: 3.97, top: 12.7, gapX: 4.76, gapY: 0 },
  'avery-5162': { ...LETTER, columns: 2, rows: 7, width: 101.6, height: 33.87, left: 3.97, top: 21.17, gapX: 4.76, gapY: 0 },
  'avery-5163': { ...LETTER, columns: 2, rows: 5, width: 101.6, height: 50.8, left: 3.97, top: 12.7, gapX: 4.76, gapY: 0 },
  'avery-5164': { ...LETTER, columns: 2, rows: 3, width: 101.6, height: 84.67, left: 3.97, top: 12.7, gapX: 4.76, gapY: 0 },
  'avery-5167': { ...LETTER, columns: 4, rows: 20, width: 44.45, height: 12.7, left: 7.14, top: 12.7, gapX: 7.94, gapY: 0 },
} satisfies { [preset: string]: LabelSheet };

export type LabelPreset = keyof typeof LABEL_SHEETS;

export function isLabelPreset(name: string): name is LabelPreset {
  return Object.hasOwn(LABEL_SHEETS, name);
}

/** Cutting and rounding may make a sheet this much larger than its page, in mm. */
const TOLERANCE = 0.1;

/**
 * Fills in what a description of a label sheet leaves out: A4, no gaps, centred on the page. Without a label size the
 * labels share the page evenly. Throws if the labels don't fit on the page.
 */
export function resolveLabelSheet(input: LabelSheetInput): LabelSheet {
  const { columns, rows, pageWidth = A4.pageWidth, pageHeight = A4.pageHeight, gapX = 0, gapY = 0 } = input;
  const across = resolveAxis('across', pageWidth, columns, gapX, input.width, input.left);
  const down = resolveAxis('down', pageHeight, rows, gapY, input.height, input.top);
  return {
    pageWidth,
    pageHeight,
    columns,
    rows,
    width: across.size,
    height: down.size,
    left: across.start,
    top: down.start,
    gapX,
    gapY,
  };
}

function resolveAxis(axis: string, page: number, count: number, gap: number, givenSize?: number, givenStart?: number) {
  const gaps = (count - 1) * gap;
  const size = givenSize ?? round((page - 2 * (givenStart ?? 0) - gaps) / count);
  const start = givenStart ?? Math.max(0, round((page - count * size - gaps) / 2));
  const needed = start + count * size + gaps;
  if (size <= 0 || needed > page + TOLERANCE) {
    throw new Error(
      size <= 0
        ? `The margins and gaps leave no room for ${count} labels ${axis} a page of ${page} mm.`
        : `${count} labels ${axis} need ${round(needed)} mm, but the page has ${page} mm.`,
    );
  }
  return { size, start };
}

/** The box of a label. Labels are counted from 0, row by row. */
export function labelBox(grid: LabelGrid, index: number): Rect {
  const column = index % grid.columns;
  const row = Math.floor(index / grid.columns);
  return {
    x: round(grid.left + column * (grid.width + grid.gapX)),
    y: round(grid.top + row * (grid.height + grid.gapY)),
    width: grid.width,
    height: grid.height,
  };
}

/** The label under a point, or null beside the labels. */
export function labelAt(grid: LabelGrid, x: number, y: number): Rect | null {
  const column = Math.floor((x - grid.left) / (grid.width + grid.gapX));
  const row = Math.floor((y - grid.top) / (grid.height + grid.gapY));
  if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) {
    return null;
  }
  const box = labelBox(grid, row * grid.columns + column);
  return x <= box.x + box.width && y <= box.y + box.height ? box : null;
}

/**
 * Splits pasted text into one text per label. Blank lines separate them; rows copied from a spreadsheet become one
 * label each, with a line for every filled cell.
 */
export function splitLabelTexts(pasted: string): string[] {
  const text = pasted.replace(/\r\n?/g, '\n').trim();
  const isTable = text.includes('\t') && !/\n[^\S\n]*\n/.test(text);
  const parts = isTable
    ? text.split('\n').map(row => row.split('\t').join('\n'))
    : text.split(/\n(?:[^\S\n]*\n)+/);
  const tidy = (part: string) =>
    part
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .join('\n');
  return parts.map(tidy).filter(Boolean);
}
