import { newId } from '@upmade/widget/client';
import { readClipId, readCsvFile, readHtmlTable, readTextTable, writeTable, type TextTable } from '../clipboard';
import type { SheetLayout } from '../layout';
import { MAX_COLS, MAX_ROWS } from '../limits';
import { fillIn } from '../locales';
import { insertLines, moveRange, pasteClip, setRange, type SpreadsheetClip } from '../sheet';
import type { SpreadsheetRange } from '../types';
import type { CellEditor } from './cell-editor';
import { followLayout, getRange, isSingleCell, selectRange, type Cell, type Selection } from './selection';
import type { SheetController } from './sheet-controller';
import { getShortcut } from './toolbar';

interface OwnClip {
  readonly id: string;
  readonly cells: SpreadsheetClip;
  readonly isCut: boolean;
}

/** Copying and pasting: within the sheet with formulas and formats, and from and to other programs as a table. */
export class GridClipboard {
  private readonly controller: SheetController;
  private readonly editor: CellEditor;
  private readonly onChange: () => void;
  private clip?: OwnClip;
  /** Where the copied cells are, for as long as they are marked. */
  private source?: Selection;

  constructor(controller: SheetController, editor: CellEditor, onChange: () => void) {
    this.controller = controller;
    this.editor = editor;
    this.onChange = onChange;
    const { input } = editor.cellField;
    input.addEventListener('copy', event => this.handleCopy(event, false));
    input.addEventListener('cut', event => this.handleCopy(event, true));
    input.addEventListener('paste', event => this.handlePaste(event));
  }

  /** The copied cells, which get a dashed outline. */
  public get range(): SpreadsheetRange | undefined {
    return this.source && getRange(this.source, this.controller.layout);
  }

  /** Removes the outline. What was copied can still be pasted. */
  public clearOutline(): boolean {
    if (!this.source) return false;
    this.source = undefined;
    // Without their outline, nobody expects the cut cells to disappear.
    if (this.clip?.isCut) this.clip = undefined;
    this.onChange();
    return true;
  }

  public followLayout(from: SheetLayout, to: SheetLayout): void {
    if (this.source) this.source = followLayout(this.source, from, to);
  }

  /** Copies from a menu. Browsers allow it during a click, if something is selected. */
  public copy(isCut: boolean): void {
    const { input } = this.editor.cellField;
    this.editor.focus();
    input.value = ' ';
    input.select();
    document.execCommand(isCut ? 'cut' : 'copy');
    input.value = '';
  }

  /** Pastes from a menu. Only the keyboard gives access to what other programs have copied. */
  public paste(): void {
    if (this.clip) this.pasteOwn(this.clip);
    else this.controller.notify({ text: fillIn(this.controller.texts.pasteHint, { keys: getShortcut('V') }) });
  }

  /** Reads a CSV file into the sheet, from a cell on. */
  public async importFile(file: Blob, { row, col }: Cell): Promise<void> {
    const { controller } = this;
    const { texts } = controller;
    const table = readCsvFile(new Uint8Array(await file.arrayBuffer()), controller.locale);
    if (!table) return controller.notify({ text: texts.noTable });
    const before = Object.entries(controller.data.cells);
    this.write(table, row, col);
    const count = before.filter(([key, value]) => controller.data.cells[key] !== value).length;
    if (count > 0) controller.notify({ text: fillIn(texts.cellsReplaced, { count: count.toLocaleString(controller.locale) }) });
  }

  private handleCopy(event: ClipboardEvent, isCut: boolean): void {
    const { controller, editor } = this;
    if (editor.isOpen || !event.clipboardData || (isCut && controller.isReadOnly)) return;
    event.preventDefault();
    const cells = controller.copy();
    if (!cells) return;
    const { top, left } = controller.range;
    const range = { top, left, bottom: top + cells.rows.length - 1, right: left + cells.cols.length - 1 };
    const id = newId();
    const { html, text } = writeTable(controller.data, controller.results.show(controller.data), range, controller.locale, id);
    event.clipboardData.setData('text/plain', text);
    event.clipboardData.setData('text/html', html);
    this.clip = { id, cells, isCut };
    this.source = controller.selection;
    this.onChange();
  }

  private handlePaste(event: ClipboardEvent): void {
    const { controller, editor } = this;
    if (editor.isOpen || !event.clipboardData) return;
    event.preventDefault();
    if (controller.isReadOnly) return;
    const html = event.clipboardData.getData('text/html');
    const text = event.clipboardData.getData('text/plain');
    const { clip } = this;
    if (clip && readClipId(html) === clip.id) return this.pasteOwn(clip);
    const table = html ? readHtmlTable(html, controller.locale) : undefined;
    const [file] = event.clipboardData.files;
    if (table) this.pasteCells(table);
    else if (text) this.write(readTextTable(text, controller.locale), controller.range.top, controller.range.left);
    else if (file && /csv|text/.test(file.type)) void this.importFile(file, { row: controller.range.top, col: controller.range.left });
  }

  private pasteOwn(clip: OwnClip): void {
    const { controller, range: source } = this;
    if (!clip.isCut || !source) return this.pasteCells(clip.cells);
    const { top, left } = controller.range;
    if (controller.update(data => moveRange(data, source, top, left)) === 'failed') return;
    this.clip = undefined;
    this.source = undefined;
    this.selectTable(top, left, clip.cells.rows.length, clip.cells.cols.length);
  }

  private pasteCells(cells: SpreadsheetClip): void {
    const { controller } = this;
    const group = newId();
    const { top, left, bottom, right } = this.getTarget();
    this.makeRoom(top + cells.rows.length, left + cells.cols.length, group);
    if (controller.update(data => pasteClip(data, cells, { top, left, bottom, right }), group) === 'failed') return;
    this.selectTable(top, left, Math.max(cells.rows.length, bottom - top + 1), Math.max(cells.cols.length, right - left + 1));
  }

  /** Whole rows and columns are filled as far as there is content. */
  private getTarget(): SpreadsheetRange {
    const { range, selection, results } = this.controller;
    if (selection.kind === 'cells') return range;
    const { bottom, right } = results.usedRange ?? range;
    return { ...range, bottom: Math.max(range.top, Math.min(range.bottom, bottom)), right: Math.max(range.left, Math.min(range.right, right)) };
  }

  private write({ rows, locale }: TextTable, row: number, col: number): void {
    const { controller } = this;
    const { range } = controller;
    const isSingle = rows.length === 1 && rows[0].length === 1;
    const width = rows.reduce((max, line) => Math.max(max, line.length), 0);
    if (width === 0) return;
    // One value fills everything that is selected.
    const target = isSingle && !isSingleCell(range) ? this.getTarget() : undefined;
    const values = target ? Array.from({ length: target.bottom - target.top + 1 }, () => new Array<string>(target.right - target.left + 1).fill(rows[0][0])) : rows;
    const group = newId();
    this.makeRoom(row + values.length, col + width, group);
    if (controller.update(data => setRange(data, row, col, values, locale), group) === 'failed') return;
    this.selectTable(row, col, values.length, values[0].length > width ? values[0].length : width);
  }

  /** Adds rows and columns at the end if a table needs them and the sheet can have them. */
  private makeRoom(rows: number, cols: number, group: string): void {
    const { controller } = this;
    const { layout } = controller;
    if (rows > layout.rows.length && rows <= MAX_ROWS) {
      controller.update(data => insertLines(data, 'rows', layout.rows.length, rows - layout.rows.length), group);
    }
    if (cols > layout.cols.length && cols <= MAX_COLS) {
      controller.update(data => insertLines(data, 'cols', layout.cols.length, cols - layout.cols.length), group);
    }
  }

  private selectTable(top: number, left: number, height: number, width: number): void {
    this.controller.select(selectRange({ top, left, bottom: top + height - 1, right: left + width - 1 }));
  }
}
