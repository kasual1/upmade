import { newId, type UpmadeWidgetChange, type UpmadeWidgetClient } from '@upmade/widget/client';
import { SpreadsheetError } from '../errors';
import { FORMAT_PROPERTIES, getFormat } from '../formats';
import { isFormula } from '../formula';
import { cellKey, cellPosition, getLayout, type SheetLayout } from '../layout';
import { findTexts, type Texts } from '../locales';
import { splitPatch } from '../patch';
import type { SheetResults } from '../results';
import {
  clearRange,
  copyRange,
  deleteLines,
  formatRange,
  getUsedRange,
  insertLines,
  moveLines,
  resizeLines,
  sortRange,
  type SheetAxisName,
} from '../sheet';
import type { SpreadsheetData, SpreadsheetFormat, SpreadsheetFormatChange, SpreadsheetPatch, SpreadsheetRange, SpreadsheetTypes } from '../types';
import { getRange, followLayout, isSingleCell, selectCell, selectLines, selectRange, type Cell, type Selection } from './selection';

/** One update may have 1,000,000 characters. */
const MAX_PATCH_LENGTH = 900_000;

export interface Notice {
  readonly text: string;
  readonly action?: { readonly text: string; readonly run: () => void };
  /** Stays until it is replaced. */
  readonly isLasting?: boolean;
}

export interface SheetListener {
  /** The data, the selection or the surroundings have changed. */
  onChange(): void;
  /** Rows or columns were inserted, deleted or moved. Comes before `onChange`. */
  onLayoutChange(from: SheetLayout, to: SheetLayout): void;
  /** Something the person should see has changed, such as what undoing brought back. */
  onReveal(range: SpreadsheetRange): void;
  onNotice(notice: Notice | undefined): void;
}

/** What the person sees and has selected, and everything they can do with it apart from typing. */
export class SheetController {
  public readonly widget: UpmadeWidgetClient<SpreadsheetTypes>;
  public readonly results: SheetResults;
  private readonly listener: SheetListener;
  private shown: SpreadsheetData;
  private shownLayout: SheetLayout;
  private selected: Selection = selectCell(0, 0);
  private isLoading = false;

  constructor(widget: UpmadeWidgetClient<SpreadsheetTypes>, results: SheetResults, listener: SheetListener) {
    this.widget = widget;
    this.results = results;
    this.listener = listener;
    this.shown = widget.data.get();
    this.shownLayout = getLayout(this.shown);
    widget.data.subscribe(change => this.receive(change));
    widget.onContextChange(() => listener.onChange());
  }

  public get data(): SpreadsheetData {
    return this.shown;
  }

  public get layout(): SheetLayout {
    return this.shownLayout;
  }

  public get locale(): string {
    return this.widget.context.locale;
  }

  public get texts(): Texts {
    return findTexts(this.locale);
  }

  public get isReadOnly(): boolean {
    return this.widget.context.readOnly;
  }

  // ── Selection ──

  public get selection(): Selection {
    return this.selected;
  }

  /** The selected cells. Whole rows and columns reach to the end of the sheet. */
  public get range(): SpreadsheetRange {
    return getRange(this.selected, this.shownLayout);
  }

  public get active(): Cell {
    return this.selected.active;
  }

  public select(selection: Selection): void {
    this.selected = selection;
    this.listener.onChange();
  }

  public isFilled({ row, col }: Cell): boolean {
    return this.shown.cells[cellKey(this.shownLayout, row, col)] !== undefined;
  }

  // ── Formulas ──

  /** Whether the formula engine is on its way. */
  public get isLoadingFormulas(): boolean {
    return this.isLoading;
  }

  /** Loads the formula engine, once. Without it, everything but formulas works. */
  public loadFormulas(): void {
    if (this.results.isLoaded || this.isLoading || this.results.error) return;
    this.isLoading = true;
    this.results.load().then(
      () => this.finishLoading(),
      () => {
        this.finishLoading();
        this.notify({ text: this.texts.noFormulas, action: { text: this.texts.tryAgain, run: () => this.retryFormulas() }, isLasting: true });
      },
    );
    this.listener.onChange();
  }

  private retryFormulas(): void {
    this.results.forgetError();
    this.loadFormulas();
  }

  private finishLoading(): void {
    this.isLoading = false;
    this.listener.onChange();
  }

  // ── Changes ──

  /** Changes the data in one undo step. */
  public update(build: (data: SpreadsheetData) => SpreadsheetPatch, group = newId()): 'changed' | 'unchanged' | 'failed' {
    if (this.isReadOnly) return 'failed';
    let patch: SpreadsheetPatch;
    try {
      patch = build(this.shown);
    } catch (error) {
      if (!(error instanceof SpreadsheetError)) throw error;
      this.notify({ text: error.code === 'limit' ? this.texts.limit : this.texts.notPossible });
      return 'failed';
    }
    const parts = splitPatch(patch, MAX_PATCH_LENGTH);
    for (const part of parts) void this.widget.data.update(part, { group });
    this.show(this.widget.data.get());
    return parts.length > 0 ? 'changed' : 'unchanged';
  }

  public notify(notice: Notice | undefined): void {
    this.listener.onNotice(notice);
  }

  public clear(): void {
    this.update(data => clearRange(data, this.range));
  }

  /** Inserts as many rows or columns as are selected, and selects the new ones. */
  public insert(axis: SheetAxisName, isBefore: boolean): void {
    const { from, count } = this.getLines(axis);
    const at = isBefore ? from : from + count;
    if (this.update(data => insertLines(data, axis, at, count)) === 'changed') this.selectLines(axis, at, count);
  }

  public deleteLines(axis: SheetAxisName): void {
    const { from, count } = this.getLines(axis);
    const other = axis === 'rows' ? this.active.col : this.active.row;
    if (this.update(data => deleteLines(data, axis, from, count)) !== 'changed') return;
    const index = Math.min(from, this.layout[axis].length - 1);
    this.select(axis === 'rows' ? selectCell(index, other) : selectCell(other, index));
  }

  /** Moves the selected rows or columns in front of another one, and keeps them selected. */
  public moveLines(axis: SheetAxisName, to: number): void {
    const { from, count } = this.getLines(axis);
    if (to < 0 || to > this.layout[axis].length) return;
    const at = to > from ? to - count : to;
    if (this.update(data => moveLines(data, axis, from, count, to)) === 'changed') this.selectLines(axis, at, count);
  }

  public resize(axis: SheetAxisName, from: number, count: number, size: number | null, group?: string): void {
    this.update(data => resizeLines(data, axis, from, count, size), group);
  }

  public format(change: SpreadsheetFormatChange, group?: string): void {
    this.update(data => formatRange(data, this.range, change), group);
  }

  /** Switches a property of all selected cells on, or off if the active cell has it. */
  public toggleFormat(property: 'bold' | 'italic' | 'underline' | 'strike' | 'wrap'): void {
    this.format({ [property]: this.activeFormat[property] ? null : true });
  }

  /** Removes every format of the selected cells. */
  public clearFormats(): void {
    this.format(Object.fromEntries(FORMAT_PROPERTIES.map(property => [property, null])));
  }

  public get activeFormat(): Partial<SpreadsheetFormat> {
    return getFormat(this.shown, this.shownLayout, this.active.row, this.active.col);
  }

  public toggleFrozen(line: 'row' | 'col'): void {
    this.update(data => ({ frozen: { [line]: data.frozen[line] ? null : true } }));
  }

  /** Sorts the selected rows, or the table around a single selected cell, by the column of the active cell. */
  public async sort(descending: boolean): Promise<void> {
    const { col } = this.active;
    const range = this.getSortRange();
    const selection = this.selection;
    if (!range) return;
    await this.results.compute(this.data).catch(() => undefined);
    this.update(data => {
      this.results.show(data);
      return sortRange(data, range, col, descending, (row, column) => this.results.at(row, column) ?? null, { locale: this.locale });
    });
    // What is selected is a place here, not the rows that were there.
    this.select(isSingleCell(getRange(selection, this.layout)) ? selection : { ...selectRange(range), active: { row: range.top, col } });
  }

  /** What is selected, or the table around the active cell, without the row with the names of the columns. */
  private getSortRange(): SpreadsheetRange | undefined {
    const used = getUsedRange(this.shown);
    if (!used) return undefined;
    const { kind } = this.selected;
    const { top, bottom } = this.range;
    const last = Math.min(bottom, used.bottom);
    const isAll = kind === 'cols' || kind === 'all';
    const range = isAll ? used : top === bottom ? this.getTable(used) : kind === 'rows' ? { ...used, top, bottom: last } : { ...this.range, bottom: last };
    return this.hasHeader(range) ? { ...range, top: range.top + 1 } : range;
  }

  /** Grows from the active cell to all sides until there is an empty row or column. */
  private getTable(used: SpreadsheetRange): SpreadsheetRange {
    let { row: top, col: left } = this.active;
    let [bottom, right] = [top, left];
    const isAnyFilled = (rows: readonly [number, number], cols: readonly [number, number]): boolean => {
      for (let row = Math.max(0, rows[0]); row <= Math.min(used.bottom, rows[1]); row++) {
        for (let col = Math.max(0, cols[0]); col <= Math.min(used.right, cols[1]); col++) if (this.isFilled({ row, col })) return true;
      }
      return false;
    };
    for (let isGrowing = true; isGrowing; ) {
      isGrowing = false;
      if (top > 0 && isAnyFilled([top - 1, top - 1], [left - 1, right + 1])) [top, isGrowing] = [top - 1, true];
      if (bottom < used.bottom && isAnyFilled([bottom + 1, bottom + 1], [left - 1, right + 1])) [bottom, isGrowing] = [bottom + 1, true];
      if (left > 0 && isAnyFilled([top, bottom], [left - 1, left - 1])) [left, isGrowing] = [left - 1, true];
      if (right < used.right && isAnyFilled([top, bottom], [right + 1, right + 1])) [right, isGrowing] = [right + 1, true];
    }
    return { top, left, bottom, right };
  }

  /** A first row of texts above something else, or one that stands out, has the names of the columns. */
  private hasHeader({ top, left, bottom, right }: SpreadsheetRange): boolean {
    if (top >= bottom) return false;
    if (this.shown.frozen.row && top === 0) return true;
    let isDifferent = false;
    for (let col = left; col <= right; col++) {
      const first = this.shown.cells[cellKey(this.shownLayout, top, col)];
      const second = this.shown.cells[cellKey(this.shownLayout, top + 1, col)];
      if (first !== undefined && (typeof first !== 'string' || isFormula(first))) return false;
      const isBold = (row: number) => getFormat(this.shown, this.shownLayout, row, col).bold === true;
      isDifferent ||= (second !== undefined && (typeof second !== 'string' || isFormula(second))) || (isBold(top) && !isBold(top + 1));
    }
    return isDifferent;
  }

  public undo(): void {
    this.widget.undo();
  }

  public redo(): void {
    this.widget.redo();
  }

  /** The selected rows or columns, or those of the selected cells. */
  public getLines(axis: SheetAxisName): { from: number; count: number } {
    const { top, left, bottom, right } = this.range;
    return axis === 'rows' ? { from: top, count: bottom - top + 1 } : { from: left, count: right - left + 1 };
  }

  public copy(): ReturnType<typeof copyRange> | undefined {
    try {
      return copyRange(this.shown, this.range);
    } catch {
      this.notify({ text: this.texts.limit });
      return undefined;
    }
  }

  private selectLines(axis: SheetAxisName, from: number, count: number): void {
    this.select(selectLines(axis, from, from + count - 1));
  }

  // ── What others do ──

  private receive({ data, patch, origin }: UpmadeWidgetChange<SpreadsheetData>): void {
    this.show(data);
    if (origin === 'rejected') this.notify({ text: this.texts.rejected });
    if (origin === 'history') this.reveal(patch as SpreadsheetPatch);
  }

  /** Selects what undoing or redoing has changed. */
  private reveal({ cells = {}, formats = {} }: SpreadsheetPatch): void {
    const keys = [...Object.keys(cells), ...Object.values(formats).flatMap(map => Object.keys(map ?? {}))];
    const found = keys.flatMap(key => cellPosition(this.shownLayout, key) ?? []);
    if (found.length === 0) return;
    const rows = found.map(({ row }) => row);
    const cols = found.map(({ col }) => col);
    const min = (values: readonly number[]) => values.reduce((a, b) => Math.min(a, b));
    const max = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b));
    const range = { top: min(rows), left: min(cols), bottom: max(rows), right: max(cols) };
    this.select(selectRange(range));
    this.listener.onReveal(range);
  }

  private show(data: SpreadsheetData): void {
    if (data === this.shown) return;
    const from = this.shownLayout;
    const to = getLayout(data);
    this.shown = data;
    this.shownLayout = to;
    if (from.rows !== to.rows || from.cols !== to.cols) {
      this.selected = followLayout(this.selected, from, to);
      this.listener.onLayoutChange(from, to);
    }
    this.listener.onChange();
  }
}
