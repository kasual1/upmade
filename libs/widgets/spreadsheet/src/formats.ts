import { mapReferences } from './formula';
import type { SheetLayout } from './layout';
import type { SpreadsheetData, SpreadsheetFormat } from './types';
import { parseNumberFormat } from './values';

/** What a property is without being set. Stored only where a row or column has it switched on. */
export const FORMAT_DEFAULTS: SpreadsheetFormat = {
  number: '',
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: '',
  fill: '',
  align: '',
  wrap: false,
  border: '',
};

export const FORMAT_PROPERTIES = Object.keys(FORMAT_DEFAULTS) as (keyof SpreadsheetFormat)[];

/** The format of a cell, its row and its column taken together. Has only the properties that are set. */
export function getFormat(data: SpreadsheetData, layout: SheetLayout, row: number, col: number): Partial<SpreadsheetFormat> {
  const format: { [property: string]: unknown } = {};
  const rowId = layout.rows.ids[row];
  const colId = layout.cols.ids[col];
  for (const property of FORMAT_PROPERTIES) {
    const values = data.formats[property];
    const value = values?.[`${rowId}:${colId}`] ?? values?.[`${rowId}:`] ?? values?.[`:${colId}`];
    if (value) format[property] = value;
  }
  return format;
}

const DATE_FUNCTION = /^=\s*(?:(?:TODAY|DATE|DATEVALUE|EDATE|EOMONTH|WORKDAY(?:\.INTL)?)|(NOW)|(TIME|TIMEVALUE))\s*\(/i;
/** Results of these have the unit of what goes in. `R` stands for a reference. */
const SAME_UNIT = /^=(?:(?:SUM|AVERAGE|MIN|MAX|MEDIAN|ABS|ROUND|ROUNDUP|ROUNDDOWN)\([^()]*\)|R(?:[+-](?:R|[\d.]+)|[*/][\d.]+)*)$/i;

/**
 * The number format a new formula starts with: dates for date functions, otherwise the one that all its formatted
 * references share, so that a sum of euros is in euros. `numberFormatOf` looks up the format at a position.
 */
export function inferNumberFormat(stored: string, layout: SheetLayout, numberFormatOf: (row: number, col: number) => string | undefined): string | undefined {
  const date = DATE_FUNCTION.exec(stored);
  if (date) return date[1] ? 'datetime' : date[2] ? 'time' : 'date';
  const found = new Set<string>();
  const shape = mapReferences(stored, ({ start }) => {
    // Whole columns have no row and whole rows no column: there the first cell decides.
    const format = numberFormatOf(layout.rows.indexOf(start.row) ?? 0, layout.cols.indexOf(start.col) ?? 0);
    if (format) found.add(format);
    return 'R';
  }).replace(/\s/g, '');
  if (found.size !== 1 || !SAME_UNIT.test(shape)) return undefined;
  const [format] = found;
  const isDate = /^(?:date|time)/.test(parseNumberFormat(format)?.kind ?? '');
  // The difference between two dates is a number of days.
  return isDate && shape.includes('-R') ? undefined : format;
}
