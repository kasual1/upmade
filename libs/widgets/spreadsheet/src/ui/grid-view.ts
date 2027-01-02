import { columnName } from '../address';
import { fitNumber, getCellText, type CellText } from '../cell-text';
import { CELL_PADDING } from '../column-width';
import { getFormat } from '../formats';
import { isFormula } from '../formula';
import { cellKey, type SheetLayout } from '../layout';
import { explainError } from '../locales';
import { getTextWidth } from '../text-width';
import type { SpreadsheetData, SpreadsheetFormat, SpreadsheetRange } from '../types';
import { getTextColor, isReadable } from './colors';
import { h, oncePerFrame, setAttribute } from './dom';
import { contains, type Cell } from './selection';
import type { SheetController } from './sheet-controller';
import { createGeometry, type SheetGeometry } from './sheet-geometry';
import { wrapText } from './wrap-text';

export const HEAD_WIDTH = 44;
export const HEAD_HEIGHT = 24;

/** Rows and columns beyond the visible ones, so that scrolling doesn't show gaps. */
const SPARE_ROWS = 6;
const SPARE_COLS = 2;
/** What there is to scroll at first, and what is added at the end. */
const MIN_ROWS = 100;
const MIN_COLS = 26;
const MORE_ROWS = 100;
const MORE_COLS = 10;
/** How far to the left a text may start that reaches into the view. */
const MAX_OVERFLOW = 24;
const SURFACE = { light: '#ffffff', dark: '#18181b' };

/** What is drawn on top of the cells. */
export interface GridMarks {
  /** `undefined` while the widget isn't in use. */
  readonly selected?: { readonly range: SpreadsheetRange; readonly active: Cell; readonly kind: string };
  /** The cells that the formula in the editor refers to. */
  readonly references: readonly { readonly range: SpreadsheetRange; readonly color: number }[];
  /** Copied cells, or the ones about to be filled. */
  readonly outlined?: SpreadsheetRange;
  readonly hasHandle: boolean;
}

/** What is at a point of the grid. */
export interface GridHit extends Cell {
  readonly part: 'cell' | 'row' | 'col' | 'corner';
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface CellView {
  readonly element: HTMLElement;
  readonly text: HTMLElement;
  /** What was painted last. Reading it back from the page would be slower. */
  painted: readonly string[];
  /** The state of the view it was painted for. */
  version: number;
  /** The last column that its text reaches into. */
  end: number;
}

interface RowView {
  readonly element: HTMLElement;
  readonly head: HTMLElement;
  readonly cells: Map<number, CellView>;
  version: number;
}

interface HeadView {
  readonly element: HTMLElement;
  version: number;
}

/** Shows the part of the sheet that is in view. */
export class GridView {
  public readonly root: HTMLElement;
  public readonly scroller: HTMLElement;
  private readonly canvas: HTMLElement;
  private readonly header: HTMLElement;
  private readonly corner: HTMLElement;
  private readonly handle = h('i', { class: 'fill-handle' });
  private readonly dropLine = h('i', { class: 'drop-line' });
  private readonly controller: SheetController;
  private readonly getMarks: () => GridMarks;
  private readonly onScroll: () => void;
  private readonly rows = new Map<number, RowView>();
  private readonly spareRows: RowView[] = [];
  private readonly heads = new Map<number, HeadView>();
  private geometry!: SheetGeometry;
  private geometryKey: readonly unknown[] = [];
  private extent = { rows: MIN_ROWS, cols: MIN_COLS };
  private marks: GridMarks = { references: [], hasHandle: false };
  private version = 0;
  private size = { width: 0, height: 0 };
  private scroll = { left: 0, top: 0 };
  /** Keeps the first row and column in view in their place while others insert rows above. */
  private anchor?: { readonly rowId: string; readonly colId: string; readonly top: number; readonly left: number };

  constructor(controller: SheetController, getMarks: () => GridMarks, onScroll: () => void) {
    this.controller = controller;
    this.getMarks = getMarks;
    this.onScroll = onScroll;
    this.corner = h('div', { class: 'corner', role: 'columnheader' });
    this.header = h('div', { class: 'header', role: 'row', 'aria-rowindex': 1 }, this.corner);
    this.canvas = h('div', { class: 'canvas', role: 'presentation' }, this.header);
    this.scroller = h('div', { class: 'scroller', role: 'grid', 'aria-multiselectable': 'true', tabindex: -1 }, this.canvas);
    this.root = h('div', { class: 'grid' }, this.scroller);
    this.scroller.addEventListener('scroll', oncePerFrame(() => this.paint()), { passive: true });
  }

  // ── Places ──

  public get layout(): SheetLayout {
    return this.controller.layout;
  }

  private get data(): SpreadsheetData {
    return this.controller.data;
  }

  private get frozen(): { readonly width: number; readonly height: number } {
    const { row, col } = this.data.frozen;
    return { width: col ? this.geometry.cols.size(0) : 0, height: row ? this.geometry.rows.size(0) : 0 };
  }

  /** How many rows fit into the view. */
  public get pageSize(): number {
    return Math.max(1, Math.floor((this.size.height - HEAD_HEIGHT - this.frozen.height) / 24) - 1);
  }

  /** The first cell in view that isn't frozen. */
  public get firstCell(): Cell {
    const { rows, cols } = this.geometry;
    const { width, height } = this.frozen;
    return { row: rows.indexAt(this.scroll.top + height + 1), col: cols.indexAt(this.scroll.left + width + 1) };
  }

  /** What is at a point of the page. Points outside belong to the nearest cell in view. */
  public getHit(clientX: number, clientY: number): GridHit {
    const { left, top } = this.scroller.getBoundingClientRect();
    const x = clientX - left;
    const y = clientY - top;
    const { rows, cols } = this.geometry;
    const { width, height } = this.frozen;
    const inX = Math.min(x, this.size.width - 1) - HEAD_WIDTH;
    const inY = Math.min(y, this.size.height - 1) - HEAD_HEIGHT;
    const col = cols.indexAt(inX < width ? Math.max(0, inX) + (width ? 0 : this.scroll.left) : inX + this.scroll.left);
    const row = rows.indexAt(inY < height ? Math.max(0, inY) + (height ? 0 : this.scroll.top) : inY + this.scroll.top);
    const isRowHead = x < HEAD_WIDTH;
    const isColHead = y < HEAD_HEIGHT;
    return { row, col, part: isRowHead && isColHead ? 'corner' : isRowHead ? 'row' : isColHead ? 'col' : 'cell' };
  }

  /** Where a cell is, relative to the grid. */
  public getBox(row: number, col: number): Box {
    const { rows, cols } = this.geometry;
    const { row: isRowFrozen, col: isColFrozen } = this.data.frozen;
    return {
      left: HEAD_WIDTH + cols.start(col) - (isColFrozen && col === 0 ? 0 : this.scroll.left),
      top: HEAD_HEIGHT + rows.start(row) - (isRowFrozen && row === 0 ? 0 : this.scroll.top),
      width: cols.size(col),
      height: rows.size(row),
    };
  }

  /** The part of the grid that cells scroll through, relative to the grid. */
  public get viewport(): Box {
    const { width, height } = this.frozen;
    const [left, top] = [HEAD_WIDTH + width, HEAD_HEIGHT + height];
    return { left, top, width: this.size.width - left, height: this.size.height - top };
  }

  public getColumnWidth(col: number): number {
    return this.geometry.cols.size(col);
  }

  public getRowHeight(row: number): number {
    return this.geometry.rows.size(row);
  }

  /** Scrolls as little as needed to show a cell. */
  public reveal({ row, col }: Cell, { rows: hasRow = true, cols: hasCol = true } = {}): void {
    this.extend(row, col);
    const { rows, cols } = this.geometry;
    const view = this.viewport;
    const { frozen } = this.data;
    const move = (scroll: number, start: number, size: number, room: number, frozenSize: number): number => {
      const from = start - frozenSize;
      return from < scroll || size > room ? from : Math.max(scroll, from + size - room);
    };
    const top = hasRow && !(frozen.row && row === 0) ? move(this.scroll.top, rows.start(row), rows.size(row), view.height, this.frozen.height) : this.scroll.top;
    const left = hasCol && !(frozen.col && col === 0) ? move(this.scroll.left, cols.start(col), cols.size(col), view.width, this.frozen.width) : this.scroll.left;
    if (top !== this.scroll.top || left !== this.scroll.left) this.scrollTo(left, top);
  }

  public scrollBy(x: number, y: number): void {
    this.scrollTo(this.scroll.left + x, this.scroll.top + y);
  }

  private scrollTo(left: number, top: number): void {
    this.scroller.scrollLeft = left;
    this.scroller.scrollTop = top;
    this.paint();
  }

  /** Remembers what is in view before the rows and columns change. */
  public holdPosition(from: SheetLayout): void {
    if (!this.geometry) return;
    const { row, col } = this.firstCell;
    this.anchor = {
      rowId: from.rows.ids[row],
      colId: from.cols.ids[col],
      top: this.scroll.top - this.geometry.rows.start(row),
      left: this.scroll.left - this.geometry.cols.start(col),
    };
  }

  /** Shows where dragged rows or columns will go, or hides the line. */
  public showDropLine(axis?: 'rows' | 'cols', index = 0): void {
    if (!axis) return this.dropLine.remove();
    const offset = this.geometry[axis].start(index);
    this.dropLine.style.cssText = axis === 'rows' ? `top:${HEAD_HEIGHT + offset - 1}px;left:0;right:0;height:3px` : `left:${HEAD_WIDTH + offset - 1}px;top:0;bottom:0;width:3px`;
    this.canvas.append(this.dropLine);
  }

  // ── Painting ──

  /** Paints everything again that is in view. */
  public render(): void {
    this.version++;
    this.marks = this.getMarks();
    this.controller.results.show(this.data);
    this.updateGeometry();
    this.followAnchor();
    const { texts } = this.controller;
    setAttribute(this.scroller, 'aria-label', texts.grid);
    setAttribute(this.scroller, 'aria-rowcount', String(this.layout.rows.length + 1));
    setAttribute(this.scroller, 'aria-colcount', String(this.layout.cols.length + 1));
    setAttribute(this.scroller, 'aria-readonly', String(this.controller.isReadOnly));
    this.corner.classList.toggle('is-whole', this.marks.selected?.kind === 'all');
    this.paint();
  }

  /** The size is measured here and not while painting, which would make the browser lay out the page each time. */
  public measure(): void {
    const { clientWidth, clientHeight } = this.scroller;
    const { width, height } = this.controller.widget.context.size;
    // Without a layout, as in a hidden page, the size from the board has to do.
    this.size = clientWidth > 0 ? { width: clientWidth, height: clientHeight } : { width, height: Math.max(0, height - 100) };
  }

  private updateGeometry(): void {
    const { data, layout, results } = this.controller;
    const key = [data.cells, data.heights, data.widths, data.formats.wrap, data.formats.bold, layout.rows, layout.cols, results.isLoaded, this.extent];
    if (key.every((value, i) => value === this.geometryKey[i])) return;
    this.geometryKey = key;
    const { bottom, right } = results.show(data).usedRange ?? { bottom: 0, right: 0 };
    this.extent = {
      rows: Math.min(layout.rows.length, Math.max(this.extent.rows, bottom + 20)),
      cols: Math.min(layout.cols.length, Math.max(this.extent.cols, right + 4)),
    };
    this.resizeCanvas();
  }

  private resizeCanvas(): void {
    const { data, results } = this.controller;
    this.geometryKey = [...this.geometryKey.slice(0, -1), this.extent];
    this.geometry = createGeometry(data, results, this.extent.rows, this.extent.cols);
    const { rows, cols } = this.geometry;
    this.canvas.style.width = `${HEAD_WIDTH + cols.start(cols.count)}px`;
    this.canvas.style.height = `${HEAD_HEIGHT + rows.start(rows.count)}px`;
  }

  private followAnchor(): void {
    if (!this.anchor) return;
    const { rowId, colId, top, left } = this.anchor;
    this.anchor = undefined;
    const row = this.layout.rows.indexOf(rowId);
    const col = this.layout.cols.indexOf(colId);
    if (row !== undefined) this.scroller.scrollTop = this.geometry.rows.start(row) + top;
    if (col !== undefined) this.scroller.scrollLeft = this.geometry.cols.start(col) + left;
  }

  /** Makes the scrollable part reach a cell. */
  private extend(row: number, col: number): void {
    const { rows, cols } = this.layout;
    if ((row < this.extent.rows && col < this.extent.cols) || !this.geometry) return;
    this.extent = {
      rows: Math.min(rows.length, Math.max(this.extent.rows, row + MORE_ROWS)),
      cols: Math.min(cols.length, Math.max(this.extent.cols, col + MORE_COLS)),
    };
    this.resizeCanvas();
  }

  private paint(): void {
    if (!this.geometry) return;
    if (this.size.width === 0) this.measure();
    this.scroll = { left: this.scroller.scrollLeft, top: this.scroller.scrollTop };
    const { width, height } = this.size;
    let { rows, cols } = this.geometry;
    const isNearEnd = this.scroll.top + height > rows.start(rows.count) - 200 && rows.count < this.layout.rows.length;
    const isNearSide = this.scroll.left + width > cols.start(cols.count) - 100 && cols.count < this.layout.cols.length;
    if (isNearEnd || isNearSide) {
      this.extend(rows.count - 1 + (isNearEnd ? 1 : 0), cols.count - 1 + (isNearSide ? 1 : 0));
      ({ rows, cols } = this.geometry);
    }
    const { frozen } = this.data;
    const first = this.firstCell;
    const firstRow = Math.max(frozen.row ? 1 : 0, first.row - SPARE_ROWS);
    const lastRow = Math.min(rows.count - 1, rows.indexAt(this.scroll.top + height - HEAD_HEIGHT) + SPARE_ROWS);
    const firstCol = Math.max(frozen.col ? 1 : 0, first.col - SPARE_COLS);
    const lastCol = Math.min(cols.count - 1, cols.indexAt(this.scroll.left + width - HEAD_WIDTH) + SPARE_COLS);
    const colRange = Array.from({ length: Math.max(0, lastCol - firstCol + 1) }, (_, i) => firstCol + i);
    if (frozen.col) colRange.unshift(0);

    for (const [row, view] of this.rows) {
      if ((row >= firstRow && row <= lastRow) || (frozen.row && row === 0)) continue;
      view.element.remove();
      this.rows.delete(row);
      this.spareRows.push(view);
    }
    this.paintHeader(colRange);
    let previous: Element = this.header;
    const place = (row: number) => {
      const view = this.getRow(row);
      if (previous.nextElementSibling !== view.element) previous.after(view.element);
      previous = view.element;
      this.paintRow(view, row, colRange);
    };
    if (frozen.row) place(0);
    for (let row = firstRow; row <= lastRow; row++) place(row);
    this.placeHandle();
    this.onScroll();
  }

  private paintHeader(columns: readonly number[]): void {
    const wanted = new Set(columns);
    for (const [col, view] of this.heads) {
      if (wanted.has(col)) continue;
      view.element.remove();
      this.heads.delete(col);
    }
    let previous: Element = this.corner;
    for (const col of columns) {
      let view = this.heads.get(col);
      if (!view) {
        view = { element: h('div', { role: 'columnheader' }, h('span'), h('i', { class: 'resizer' })), version: -1 };
        this.heads.set(col, view);
      }
      if (previous.nextElementSibling !== view.element) previous.after(view.element);
      previous = view.element;
      if (view.version === this.version) continue;
      view.version = this.version;
      const { element } = view;
      const name = columnName(col);
      if (element.firstElementChild!.textContent !== name) element.firstElementChild!.textContent = name;
      setAttribute(element, 'aria-colindex', String(col + 2));
      setAttribute(element, 'aria-label', this.controller.texts.column.replace('{name}', name));
      const isFrozen = this.data.frozen.col && col === 0;
      element.className = `col-head${isFrozen ? ' is-frozen' : ''}${this.getHeadState('col', col)}`;
      element.style.cssText = `${isFrozen ? '' : `left:${HEAD_WIDTH + this.geometry.cols.start(col)}px;`}width:${this.geometry.cols.size(col)}px`;
    }
  }

  /** Whether a row or column has selected cells, or is selected as a whole. */
  private getHeadState(axis: 'row' | 'col', index: number): string {
    const { selected } = this.marks;
    if (!selected) return '';
    const { range, kind } = selected;
    const isIn = axis === 'row' ? index >= range.top && index <= range.bottom : index >= range.left && index <= range.right;
    if (!isIn) return '';
    return kind === 'all' || kind === `${axis}s` ? ' is-whole' : ' is-selected';
  }

  private getRow(row: number): RowView {
    let view = this.rows.get(row);
    if (!view) {
      view = this.spareRows.pop();
      if (!view) {
        const head = h('div', { class: 'row-head', role: 'rowheader' }, h('span'), h('i', { class: 'resizer' }));
        view = { element: h('div', { role: 'row' }, head), head, cells: new Map(), version: -1 };
      }
      view.version = -1;
      for (const cell of view.cells.values()) cell.version = -1;
      this.rows.set(row, view);
    }
    return view;
  }

  private paintRow(view: RowView, row: number, columns: readonly number[]): void {
    const { element, head, cells } = view;
    if (view.version !== this.version) {
      view.version = this.version;
      const isFrozen = this.data.frozen.row && row === 0;
      element.className = isFrozen ? 'row is-frozen' : 'row';
      element.style.cssText = `${isFrozen ? '' : `top:${HEAD_HEIGHT + this.geometry.rows.start(row)}px;`}height:${this.geometry.rows.size(row)}px`;
      setAttribute(element, 'aria-rowindex', String(row + 2));
      head.className = `row-head${this.getHeadState('row', row)}`;
      const name = String(row + 1);
      if (head.firstElementChild!.textContent !== name) head.firstElementChild!.textContent = name;
      setAttribute(head, 'aria-label', this.controller.texts.row.replace('{name}', name));
    }
    const start = this.findOverflowStart(row, columns);
    const shown = start === undefined ? columns : [...columns, start].sort((a, b) => a - b);
    if (cells.size > 0) {
      const wanted = new Set(shown);
      for (const [col, cell] of cells) {
        if (wanted.has(col)) continue;
        cell.element.remove();
        cells.delete(col);
      }
    }
    let previous: Element = head;
    let reach = -1;
    for (const col of shown) {
      let cell = cells.get(col);
      if (!cell) {
        const text = h('span', { class: 'text' });
        cell = { element: h('div', { role: 'gridcell' }, text), text, painted: [], version: -1, end: col };
        cells.set(col, cell);
      }
      if (previous.nextElementSibling !== cell.element) previous.after(cell.element);
      previous = cell.element;
      if (cell.version !== this.version) this.paintCell(cell, row, col, col < reach);
      cell.version = this.version;
      reach = Math.max(reach, cell.end);
    }
  }

  /** A column left of the view with a text that reaches into it. */
  private findOverflowStart(row: number, columns: readonly number[]): number | undefined {
    const first = this.data.frozen.col ? columns[1] : columns[0];
    if (!first || this.controller.isFilled({ row, col: first })) return undefined;
    const last = Math.max(this.data.frozen.col ? 1 : 0, first - MAX_OVERFLOW);
    for (let col = first - 1; col >= last; col--) {
      if (!this.controller.isFilled({ row, col })) continue;
      const text = this.getText(row, col);
      return text && this.getOverflow(row, col, text, this.getFormat(row, col)).end >= first ? col : undefined;
    }
    return undefined;
  }

  private getFormat(row: number, col: number): Partial<SpreadsheetFormat> {
    return getFormat(this.data, this.layout, row, col);
  }

  private getText(row: number, col: number): CellText | undefined {
    return getCellText(this.controller.results.at(row, col), this.getFormat(row, col).number, this.controller.locale);
  }

  /** How far a text reaches into the empty cells on its right. */
  private getOverflow(row: number, col: number, { text, kind }: CellText, format: Partial<SpreadsheetFormat>): { end: number; width: number } {
    const { cols } = this.geometry;
    let width = cols.size(col);
    if (kind !== 'text' || format.wrap || (format.align && format.align !== 'left') || text.includes('\n')) return { end: col, width };
    const wanted = getTextWidth(text, format) + 2 * CELL_PADDING;
    let end = col;
    while (width < wanted && end + 1 < cols.count && !(this.data.frozen.col && col === 0)) {
      if (this.controller.isFilled({ row, col: end + 1 }) || this.controller.results.at(row, end + 1) !== null) break;
      end++;
      width += cols.size(end);
    }
    return { end, width };
  }

  private paintCell(view: CellView, row: number, col: number, isCovered: boolean): void {
    const { controller, geometry, data, marks } = this;
    const { locale, results } = controller;
    const result = results.at(row, col);
    const format = this.getFormat(row, col);
    const shown = getCellText(result, format.number, locale);
    const width = geometry.cols.size(col);
    const room = width - 2 * CELL_PADDING - 1;
    const isFrozen = data.frozen.col && col === 0;
    let className = isFrozen ? 'cell is-frozen' : 'cell';
    let style = `${isFrozen ? '' : `left:${HEAD_WIDTH + geometry.cols.start(col)}px;`}width:${width}px;`;
    let text = shown?.text ?? '';
    let textStyle = '';
    let end = col;
    if (shown) {
      if (shown.kind === 'number') {
        text = fitNumber(text, result as number, format.number, locale, room, value => getTextWidth(value, format));
      } else if (format.wrap || text.includes('\n')) {
        text = wrapText(text, format.wrap ? room : Infinity, format).join('\n');
      } else {
        const overflow = this.getOverflow(row, col, shown, format);
        end = overflow.end;
        if (end > col) textStyle = `width:${overflow.width - 1}px`;
      }
      const align = format.align || (shown.kind === 'number' ? 'right' : shown.kind === 'text' ? '' : 'center');
      if (align) className += ` align-${align}`;
      if (shown.kind === 'error') className += ' is-error';
      if (shown.kind === 'pending') className += ' is-pending';
      if (format.bold) className += ' is-bold';
      if (format.italic) className += ' is-italic';
      if (format.underline || format.strike) style += `text-decoration:${format.underline ? 'underline ' : ''}${format.strike ? 'line-through' : ''};`;
      const surface = format.fill || (controller.widget.context.theme.isDark ? SURFACE.dark : SURFACE.light);
      const color = format.color && isReadable(format.color, surface) ? format.color : format.fill ? getTextColor(format.fill) : '';
      if (color) style += `color:${color};`;
    }
    if (format.fill) {
      className += ' is-filled';
      style += `background-color:${format.fill};`;
    }
    if (isCovered || end > col) className += ' is-open';
    className += this.getBorders(row, col) + this.getMarkClasses(row, col);

    view.end = end;
    const { element, painted } = view;
    if (painted[0] !== className) element.className = className;
    if (painted[1] !== style) element.style.cssText = style;
    if (painted[2] !== text) view.text.textContent = text;
    if (painted[3] !== textStyle) view.text.style.cssText = textStyle;
    view.painted = [className, style, text, textStyle];
    setAttribute(element, 'aria-colindex', String(col + 2));
    setAttribute(element, 'aria-selected', marks.selected && contains(marks.selected.range, row, col) ? 'true' : undefined);
    setAttribute(element, 'title', this.getHint(shown, text, row, col));
  }

  /** Explains an error, or shows a number that doesn't fit. */
  private getHint(shown: CellText | undefined, text: string, row: number, col: number): string | undefined {
    if (shown?.kind === 'error') return explainError(shown.text, this.controller.texts);
    if (shown?.kind === 'number' && text !== shown.text) return shown.text;
    const value = shown?.kind === 'pending' ? this.data.cells[cellKey(this.layout, row, col)] : undefined;
    return isFormula(value) ? this.controller.texts.loading : undefined;
  }

  /** The lines of a cell. Neighbours share them, so it also draws the left and top lines of the next cells. */
  private getBorders(row: number, col: number): string {
    const { border } = this.data.formats;
    if (!hasEntries(border)) return '';
    const at = (r: number, c: number): string => {
      const [rowId, colId] = [this.layout.rows.ids[r], this.layout.cols.ids[c]];
      return border[`${rowId}:${colId}`] ?? border[`${rowId}:`] ?? border[`:${colId}`] ?? '';
    };
    const own = at(row, col);
    let classes = '';
    if (own.includes('r') || at(row, col + 1).includes('l')) classes += ' line-right';
    if (own.includes('b') || at(row + 1, col).includes('t')) classes += ' line-bottom';
    if (row === 0 && own.includes('t')) classes += ' line-top';
    if (col === 0 && own.includes('l')) classes += ' line-left';
    return classes;
  }

  private getMarkClasses(row: number, col: number): string {
    const { selected, references, outlined } = this.marks;
    let classes = '';
    if (selected && contains(selected.range, row, col)) {
      const isActive = selected.active.row === row && selected.active.col === col;
      classes += isActive ? ' is-active' : ` is-selected${getEdges(selected.range, row, col, 'edge')}`;
    }
    // The last one wins where references overlap.
    const reference = references.filter(({ range }) => contains(range, row, col)).at(-1);
    if (reference) classes += ` mark mark-${reference.color}${getEdges(reference.range, row, col, 'mark')}`;
    else if (outlined && contains(outlined, row, col)) classes += ` mark is-dashed${getEdges(outlined, row, col, 'mark')}`;
    return classes;
  }

  private placeHandle(): void {
    const { selected, hasHandle } = this.marks;
    const cell = hasHandle && selected?.kind === 'cells' ? this.rows.get(selected.range.bottom)?.cells.get(selected.range.right) : undefined;
    if (!cell) this.handle.remove();
    else if (this.handle.parentElement !== cell.element) cell.element.append(this.handle);
  }
}

function getEdges({ top, left, bottom, right }: SpreadsheetRange, row: number, col: number, name: string): string {
  return `${row === top ? ` ${name}-top` : ''}${row === bottom ? ` ${name}-bottom` : ''}${col === left ? ` ${name}-left` : ''}${col === right ? ` ${name}-right` : ''}`;
}

function hasEntries(map: object): boolean {
  for (const _ in map) return true;
  return false;
}
