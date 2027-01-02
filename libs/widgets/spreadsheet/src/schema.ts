import { MAX_CELLS, MAX_COLS, MAX_ROWS, MAX_SIZE, MAX_TEXT_LENGTH, MIN_SIZE } from './limits';
import type { SpreadsheetData } from './types';

/** Version of the stored form. Raise it with every change that older code can't read, and add a migration. */
export const SPREADSHEET_DATA_VERSION = 1;

export const INITIAL_DATA: SpreadsheetData = {
  rows: {},
  cols: {},
  deletedRows: {},
  deletedCols: {},
  cells: {},
  formats: { number: {}, bold: {}, italic: {}, underline: {}, strike: {}, color: {}, fill: {}, align: {}, wrap: {}, border: {} },
  heights: {},
  widths: {},
  frozen: {},
};

const LINE_ID = '^[a-z0-9]{1,16}$';
const CELL_KEY = '^[a-z0-9]{1,16}:[a-z0-9]{1,16}$';
/** A cell, a whole row (`7:`) or a whole column (`:3`). */
const FORMAT_KEY = '^[a-z0-9]{0,16}:[a-z0-9]{0,16}$';
const COLOR = { type: 'string', pattern: '^(#[0-9a-f]{6})?$' };

/** Deleted rows stay in the maps, and everyone can insert at the same time. So there can be more than the sheet shows. */
const lines = (max: number, value: object) => ({
  type: 'object',
  maxProperties: max * 4,
  propertyNames: { pattern: LINE_ID },
  additionalProperties: value,
});
const ORDER = { type: 'number' };
const SIZE = { type: 'number', minimum: MIN_SIZE, maximum: MAX_SIZE };
const format = (value: object) => ({
  type: 'object',
  maxProperties: MAX_CELLS * 2,
  propertyNames: { pattern: FORMAT_KEY },
  additionalProperties: value,
});

/** JSON Schema of {@link SpreadsheetData}. */
export const SPREADSHEET_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rows', 'cols', 'deletedRows', 'deletedCols', 'cells', 'formats', 'heights', 'widths', 'frozen'],
  properties: {
    rows: lines(MAX_ROWS, ORDER),
    cols: lines(MAX_COLS, ORDER),
    deletedRows: lines(MAX_ROWS, { const: true }),
    deletedCols: lines(MAX_COLS, { const: true }),
    cells: {
      type: 'object',
      // Two people can fill the last free cells at the same time.
      maxProperties: MAX_CELLS * 2,
      propertyNames: { pattern: CELL_KEY },
      additionalProperties: { type: ['string', 'number', 'boolean'], maxLength: MAX_TEXT_LENGTH },
    },
    formats: {
      type: 'object',
      additionalProperties: false,
      properties: {
        number: format({ type: 'string', pattern: '^((number|percent)(:[0-9])?|currency:[A-Z]{3}(:[0-9])?|date|datetime|time)?$' }),
        bold: format({ type: 'boolean' }),
        italic: format({ type: 'boolean' }),
        underline: format({ type: 'boolean' }),
        strike: format({ type: 'boolean' }),
        color: format(COLOR),
        fill: format(COLOR),
        align: format({ enum: ['left', 'center', 'right', ''] }),
        wrap: format({ type: 'boolean' }),
        border: format({ type: 'string', pattern: '^t?r?b?l?$' }),
      },
    },
    heights: lines(MAX_ROWS, SIZE),
    widths: lines(MAX_COLS, SIZE),
    frozen: { type: 'object', additionalProperties: false, properties: { row: { const: true }, col: { const: true } } },
  },
};
