/**
 * What a cell holds:
 * - A string starting with `=` is a formula. It names rows and columns by their ids, see `formula.ts`.
 * - A string starting with `'` is the text after it. Only texts starting with `=` or `'` need this.
 * - Any other string is that text. Numbers and booleans are themselves, dates are numbers with a date format.
 */
export type SpreadsheetValue = string | number | boolean;

/** Each property is a map of its own, so that two people can format the same cell at the same time. */
export interface SpreadsheetFormat {
  /** How numbers are shown, e.g. `number:2`, `currency:EUR`, `percent:1`, `date`, `datetime` or `time`. */
  number: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** Text colour, `#rrggbb`. */
  color: string;
  /** Background colour, `#rrggbb`. */
  fill: string;
  align: 'left' | 'center' | 'right' | '';
  wrap: boolean;
  /** The sides with a line, in the order `trbl`, e.g. `tb`. */
  border: string;
}

/** `false` and `''` switch a property off where the row or column has it. */
export type SpreadsheetFormatMaps = { readonly [P in keyof SpreadsheetFormat]: { readonly [key: string]: SpreadsheetFormat[P] } };

/**
 * The shared data. Rows and columns have ids that never change: row `7` and column `3` exist by default and stand at
 * 7 and 3, added ones have random ids. A cell's key is `row:column`. Nothing is stored for empty cells.
 *
 * The outer objects always exist. Without them, undoing the first bold cell would also hide everyone else's.
 */
export interface SpreadsheetData {
  /** Where rows stand. Only those that differ from the default. */
  readonly rows: { readonly [rowId: string]: number };
  readonly cols: { readonly [colId: string]: number };
  /**
   * Deleted rows keep their place, so that ranges that end there know where they ended. This is a map of its own,
   * because otherwise sorting at the same time would bring a deleted row back.
   */
  readonly deletedRows: { readonly [rowId: string]: true };
  readonly deletedCols: { readonly [colId: string]: true };
  readonly cells: { readonly [key: string]: SpreadsheetValue };
  /** Keys as in `cells`, plus `row:` and `:column` for whole rows and columns. A cell wins over its row, a row over its column. */
  readonly formats: SpreadsheetFormatMaps;
  /** Row heights in pixels. */
  readonly heights: { readonly [rowId: string]: number };
  /** Column widths in pixels. */
  readonly widths: { readonly [colId: string]: number };
  /** Whether the first row and the first column stay in view while scrolling. */
  readonly frozen: { readonly row?: true; readonly col?: true };
}

type PatchMap<V> = { [key: string]: V | null };

/** A JSON Merge Patch for {@link SpreadsheetData}: `null` removes. */
export interface SpreadsheetPatch {
  rows?: PatchMap<number>;
  cols?: PatchMap<number>;
  deletedRows?: PatchMap<true>;
  deletedCols?: PatchMap<true>;
  cells?: PatchMap<SpreadsheetValue>;
  formats?: { [P in keyof SpreadsheetFormat]?: PatchMap<SpreadsheetFormat[P]> };
  heights?: PatchMap<number>;
  widths?: PatchMap<number>;
  frozen?: PatchMap<true>;
}

/** Positions, counted from 0. All four belong to the range. */
export interface SpreadsheetRange {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

/** What a cell comes to. `null` is an empty cell, or a formula with an empty text as its result. */
export type SpreadsheetResult = string | number | boolean | null | { readonly error: string };

/** Format changes as agents and the toolbar send them. `null` removes a property. */
export type SpreadsheetFormatChange = { readonly [P in keyof SpreadsheetFormat]?: SpreadsheetFormat[P] | null };

/** A value as agents read and write it: formulas in A1 form, errors as their text, dates as `2026-03-01`, `null` for an empty cell. */
export type SpreadsheetInput = string | number | boolean | null;

/** Where lines are drawn in a range. `all` is around every cell. */
export type SpreadsheetBorders = 'all' | 'outline' | 'top' | 'bottom' | 'none';

/** Formats as agents set them: borders by name, and the width of the columns. */
export type SpreadsheetAgentFormat = Omit<SpreadsheetFormatChange, 'border'> & {
  readonly border?: SpreadsheetBorders;
  /** In pixels. `auto` makes the columns as wide as their content. */
  readonly width?: number | 'auto';
};

/** Every action that takes cell names also takes the layout token of the last answer, and refuses to work if rows or columns have moved since. */
interface WithLayout {
  layout?: string;
}

export interface SpreadsheetTypes {
  data: SpreadsheetData;
  actions: {
    get_range: {
      input: { range?: string };
      output: { range: string; values: SpreadsheetInput[][]; formulas: { [cell: string]: string }; layout: string };
    };
    set_cells: {
      input: WithLayout & { cells: { [cell: string]: SpreadsheetInput } };
      output: { changed: number; results: { [cell: string]: SpreadsheetInput }; omitted?: number; errors?: { [cell: string]: string } };
    };
    insert_rows: { input: WithLayout & { before: number; count?: number }; output: { inserted: string; layout: string } };
    insert_columns: { input: WithLayout & { before: string; count?: number }; output: { inserted: string; layout: string } };
    delete_rows: { input: WithLayout & { from: number; count?: number }; output: { deleted: string; brokenFormulas?: string[]; layout: string } };
    delete_columns: { input: WithLayout & { from: string; count?: number }; output: { deleted: string; brokenFormulas?: string[]; layout: string } };
    format_cells: { input: WithLayout & { range: string; format: SpreadsheetAgentFormat }; output: { range: string } };
    sort_range: { input: WithLayout & { range: string; by: string; descending?: boolean }; output: { rows: number; layout: string } };
  };
  exports: 'csv' | 'xlsx';
  resources: 'engine' | 'engine.wasm' | 'xlsx';
}
