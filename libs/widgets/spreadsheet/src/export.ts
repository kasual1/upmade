import { DEFAULT_COLUMN_WIDTH, DEFAULT_ROW_HEIGHT } from './column-width';
import { writeCsv } from './csv';
import { getFormat } from './formats';
import { decodeFormula, isFormula } from './formula';
import { cellKey, getLayout } from './layout';
import type { SheetResults } from './results';
import type { SpreadsheetData, SpreadsheetFormat, SpreadsheetResult } from './types';
import { isoDate, parseNumberFormat, separators } from './values';

/** A sheet as the XLSX writer takes it. Everything is by position. */
export interface ExportSheet {
  readonly locale: string;
  readonly rows: readonly (readonly (ExportCell | null)[])[];
  /** In pixels. */
  readonly widths: readonly number[];
  readonly heights: readonly (number | undefined)[];
  readonly frozenRows: number;
  readonly frozenCols: number;
}

export interface ExportCell {
  readonly value: SpreadsheetResult;
  /** In A1 form, without the equals sign. */
  readonly formula?: string;
  readonly format: Partial<SpreadsheetFormat>;
}

/**
 * The values as CSV, the way Excel opens it in the person's language: where the decimal separator is a comma, a
 * semicolon separates the columns.
 */
export async function exportCsv(data: SpreadsheetData, results: SheetResults, locale: string): Promise<Blob> {
  await results.compute(data);
  results.show(data);
  const range = results.usedRange;
  const layout = getLayout(data);
  const rows = range
    ? results.range(range).map((line, row) =>
        line.map((result = null, col) => {
          const number = getFormat(data, layout, row, col).number;
          const kind = number && typeof result === 'number' ? parseNumberFormat(number)?.kind : undefined;
          return kind === 'date' || kind === 'datetime' || kind === 'time' ? (isoDate(result as number, kind) ?? result) : result;
        }),
      )
    : [];
  const { decimal } = separators(locale);
  return new Blob([writeCsv(rows, { separator: decimal === ',' ? ';' : ',', decimal, bom: true })], { type: 'text/csv' });
}

/** Collects what goes into an XLSX file: the filled cells and everything formatted between them. */
export async function prepareXlsx(data: SpreadsheetData, results: SheetResults, locale: string): Promise<ExportSheet> {
  await results.compute(data);
  results.show(data);
  const layout = getLayout(data);
  const { bottom, right } = results.usedRange ?? { bottom: -1, right: -1 };
  const values = bottom < 0 ? [] : results.range({ top: 0, left: 0, bottom, right });
  const isFilled = (row: number, col: number) => data.cells[cellKey(layout, row, col)] !== undefined;
  /** Whether the result goes on in an empty cell beside the formula. Excel has another form for such formulas. */
  const isSpilling = (row: number, col: number) =>
    [[row + 1, col], [row, col + 1]].some(([r, c]) => !isFilled(r, c) && (results.at(r, c) ?? null) !== null);
  const rows = values.map((line, row) =>
    line.map((result = null, col): ExportCell | null => {
      const value = data.cells[cellKey(layout, row, col)];
      const format = getFormat(data, layout, row, col);
      if (result === null && value === undefined && Object.keys(format).length === 0) return null;
      const formula = isFormula(value) && !isSpilling(row, col) ? decodeFormula(value, layout).slice(1) : undefined;
      return { value: result, formula, format };
    }),
  );
  return {
    locale,
    rows,
    widths: layout.cols.ids.slice(0, right + 1).map(id => data.widths[id] ?? DEFAULT_COLUMN_WIDTH),
    heights: layout.rows.ids.slice(0, bottom + 1).map(id => (data.heights[id] === DEFAULT_ROW_HEIGHT ? undefined : data.heights[id])),
    frozenRows: data.frozen.row ? 1 : 0,
    frozenCols: data.frozen.col ? 1 : 0,
  };
}
