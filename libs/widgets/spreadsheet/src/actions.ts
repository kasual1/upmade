import type { UpmadeWidgetActionContext, UpmadeWidgetClientOptions, UpmadeWidgetData } from '@upmade/widget/client';
import { cellName, columnIndex, columnName, parseRange, rangeName } from './address';
import { getAutoWidths } from './column-width';
import { SpreadsheetError } from './errors';
import { getFormat } from './formats';
import { BROKEN_REFERENCE, decodeFormula, isFormula } from './formula';
import { cellKey, cellPosition, getLayout, layoutToken, type SheetLayout } from './layout';
import type { SheetResults } from './results';
import { deleteLines, formatRange, insertLines, resizeLines, setBorders, setCells, sortRange, type SheetAxisName } from './sheet';
import type { SpreadsheetData, SpreadsheetInput, SpreadsheetRange, SpreadsheetResult, SpreadsheetTypes } from './types';
import { isoDate, parseNumberFormat } from './values';

const MAX_CELLS_PER_READ = 2_000;
/** An answer may have 50,000 characters in total. */
const MAX_ANSWER_LENGTH = 48_000;
const MAX_RESULTS = 500;
/** Errors and names of cells are listed up to here. */
const MAX_LISTED = 50;

/** What agents are told about a formula that has no result. */
const ERRORS: { readonly [error: string]: string } = {
  '#NAME?': 'Unknown function or name. Function names are English and texts need double quotes.',
  '#REF!': 'It refers to a deleted cell or to one outside the sheet.',
  '#DIV/0!': 'It divides by zero or by an empty cell.',
  '#VALUE!': 'A value has the wrong type, such as a text where a number is needed.',
  '#CIRC!': 'It depends on its own result.',
  '#N/A': 'A value was not found.',
  '#NUM!': 'A number is not possible here.',
  '#SPILL!': 'It fills several cells, and some of them are not empty.',
  '#ERROR!': 'The formula is not complete or not valid. Check brackets, and use commas between arguments.',
};

export type Actions = NonNullable<UpmadeWidgetClientOptions<SpreadsheetTypes>['actions']>;
type Context = UpmadeWidgetActionContext<SpreadsheetData>;

/** The handlers for agents and the app. They work with the data alone, so they also run while the widget is out of view. */
export function createActions(results: SheetResults, getLocale: () => string): Actions {
  return {
    async get_range({ range }, { data }) {
      await results.compute(data.get());
      const sheet = data.get();
      const layout = getLayout(sheet);
      results.show(sheet);
      const area = range === undefined ? (results.usedRange ?? { top: 0, left: 0, bottom: 0, right: 0 }) : readRange(results, layout, range);
      checkSize(area);
      const formulas: { [cell: string]: string } = {};
      const values = results.range(area).map((line, i) =>
        line.map((result, j) => {
          const row = area.top + i;
          const col = area.left + j;
          const value = sheet.cells[cellKey(layout, row, col)];
          if (isFormula(value)) formulas[cellName(row, col)] = decodeFormula(value, layout);
          return toOutput(result, getFormat(sheet, layout, row, col).number);
        }),
      );
      const answer = { range: rangeName(area), values, formulas, layout: layoutToken(layout) };
      if (JSON.stringify(answer).length > MAX_ANSWER_LENGTH) throw tooLarge(area, 'The texts are too long to read all of them at once', Math.ceil((area.bottom - area.top + 1) / 4));
      return answer;
    },

    async set_cells({ cells, layout: token }, { data }) {
      const before = data.get();
      checkLayout(before, token);
      const patch = setCells(before, cells);
      void data.update(patch);
      // The cells can be set even if nothing computes them now.
      await results.compute(data.get()).catch(() => undefined);
      const sheet = data.get();
      const layout = getLayout(sheet);
      results.show(sheet);
      const values: { [cell: string]: SpreadsheetInput } = {};
      const errors: { [cell: string]: string } = {};
      let formulaCount = 0;
      let errorCount = 0;
      for (const key of Object.keys(patch.cells ?? {})) {
        const position = cellPosition(layout, key);
        if (!position || !isFormula(sheet.cells[key])) continue;
        const name = cellName(position.row, position.col);
        const result = results.at(position.row, position.col);
        const reason = explain(result, results.error);
        if (reason && errorCount++ < MAX_LISTED) errors[name] = reason;
        if (formulaCount++ < MAX_RESULTS) values[name] = toOutput(result, getFormat(sheet, layout, position.row, position.col).number);
      }
      return {
        changed: Object.keys(patch.cells ?? {}).length,
        results: values,
        ...(formulaCount > MAX_RESULTS && { omitted: formulaCount - MAX_RESULTS }),
        ...(errorCount > 0 && { errors }),
      };
    },

    insert_rows: ({ before, count, layout }, { data }) => insert(data, 'rows', before - 1, count, layout),
    insert_columns: ({ before, count, layout }, { data }) => insert(data, 'cols', readColumn(before), count, layout),
    delete_rows: ({ from, count, layout }, { data }) => remove(data, 'rows', from - 1, count, layout),
    delete_columns: ({ from, count, layout }, { data }) => remove(data, 'cols', readColumn(from), count, layout),

    async format_cells({ range, format: { border, width, ...format }, layout }, { data }) {
      checkLayout(data.get(), layout);
      const area = parseRange(range, getLayout(data.get()).rows.length, getLayout(data.get()).cols.length);
      void data.update(formatRange(data.get(), area, format));
      if (border) void data.update(setBorders(data.get(), area, border));
      const count = area.right - area.left + 1;
      if (typeof width === 'number') void data.update(resizeLines(data.get(), 'cols', area.left, count, width));
      if (width === 'auto') {
        await results.compute(data.get());
        const sheet = data.get();
        for (const [i, size] of getAutoWidths(sheet, results.show(sheet), area.left, count, getLocale()).entries()) {
          void data.update(resizeLines(data.get(), 'cols', area.left + i, 1, size));
        }
      }
      return { range: rangeName(area) };
    },

    async sort_range({ range, by, descending = false, layout }, { data }) {
      checkLayout(data.get(), layout);
      await results.compute(data.get());
      const sheet = data.get();
      const area = readRange(results.show(sheet), getLayout(sheet), range);
      const valueAt = (row: number, col: number): SpreadsheetResult => results.at(row, col) ?? null;
      void data.update(sortRange(sheet, area, readColumn(by), descending, valueAt));
      return { rows: area.bottom - area.top + 1, layout: layoutToken(getLayout(data.get())) };
    },
  };
}

/** Why a formula has no result, or `undefined` if it has one. */
function explain(result: SpreadsheetResult | undefined, loadError: Error | undefined): string | undefined {
  if (result === undefined) return `The result is unknown, because formulas can't be computed now. ${loadError?.message ?? ''}`.trim();
  return typeof result === 'object' && result !== null ? (ERRORS[result.error] ?? 'The formula has no result.') : undefined;
}

function insert(data: UpmadeWidgetData<SpreadsheetData>, axis: SheetAxisName, at: number, count = 1, token?: string) {
  checkLayout(data.get(), token);
  void data.update(insertLines(data.get(), axis, at, count));
  return { inserted: linesName(axis, at, count), layout: layoutToken(getLayout(data.get())) };
}

function remove(data: Context['data'], axis: SheetAxisName, from: number, count = 1, token?: string) {
  checkLayout(data.get(), token);
  const broken = new Set(findBroken(data.get()));
  void data.update(deleteLines(data.get(), axis, from, count));
  const layout = getLayout(data.get());
  const names = findBroken(data.get()).flatMap(key => {
    const position = broken.has(key) ? undefined : cellPosition(layout, key);
    return position ? [cellName(position.row, position.col)] : [];
  });
  return { deleted: linesName(axis, from, count), ...(names.length > 0 && { brokenFormulas: names.slice(0, MAX_LISTED) }), layout: layoutToken(layout) };
}

/** The keys of the cells whose formula refers to something that is gone. */
function findBroken(data: SpreadsheetData): string[] {
  const layout = getLayout(data);
  return Object.keys(data.cells).filter(key => {
    const value = data.cells[key];
    return isFormula(value) && decodeFormula(value, layout).includes(BROKEN_REFERENCE);
  });
}

function linesName(axis: SheetAxisName, from: number, count: number): string {
  const name = (index: number) => (axis === 'rows' ? String(index + 1) : columnName(index));
  return `${name(from)}:${name(from + count - 1)}`;
}

function checkLayout(data: SpreadsheetData, token: string | undefined): void {
  if (token === undefined || token === layoutToken(getLayout(data))) return;
  throw new SpreadsheetError('layout', 'Rows or columns were inserted, deleted or moved since you got this layout, so cell names may mean other cells now. Call get_range again, then use its new layout.');
}

function readColumn(name: string): number {
  if (!/^[A-Z]{1,3}$/i.test(name)) throw new SpreadsheetError('range', `"${name}" is not a column. Use its letter, e.g. "C".`);
  return columnIndex(name);
}

/** Reads a range. Whole columns and rows end where the content ends. */
function readRange(results: SheetResults, { rows, cols }: SheetLayout, text: string): SpreadsheetRange {
  const range = parseRange(text, rows.length, cols.length);
  const used = results.usedRange ?? { bottom: 0, right: 0 };
  const isColumns = !/\d/.test(text);
  const isRows = !/[a-z]/i.test(text);
  return {
    ...range,
    bottom: isColumns ? Math.max(range.top, Math.min(range.bottom, used.bottom)) : range.bottom,
    right: isRows ? Math.max(range.left, Math.min(range.right, used.right)) : range.right,
  };
}

function checkSize(range: SpreadsheetRange): void {
  const width = range.right - range.left + 1;
  const count = (range.bottom - range.top + 1) * width;
  if (count <= MAX_CELLS_PER_READ) return;
  throw tooLarge(range, `It has ${count} cells, and at most ${MAX_CELLS_PER_READ} can be read at once`, Math.floor(MAX_CELLS_PER_READ / width));
}

/** Names a smaller range that works, so that the next attempt succeeds. */
function tooLarge({ top, left, bottom, right }: SpreadsheetRange, reason: string, rows: number): SpreadsheetError {
  const part = rows > 0 ? { top, left, bottom: top + rows - 1, right } : { top, left, bottom: top, right: left + MAX_CELLS_PER_READ - 1 };
  return new SpreadsheetError('limit', `${rangeName({ top, left, bottom, right })} is too large. ${reason}. Read it in parts, starting with ${rangeName(part)}.`);
}

function toOutput(result: SpreadsheetResult | undefined, number: string | undefined): SpreadsheetInput {
  if (result === undefined) return null;
  if (typeof result === 'object') return result && result.error;
  const kind = number && typeof result === 'number' ? parseNumberFormat(number)?.kind : undefined;
  return kind === 'date' || kind === 'datetime' || kind === 'time' ? (isoDate(result as number, kind) ?? result) : result;
}

