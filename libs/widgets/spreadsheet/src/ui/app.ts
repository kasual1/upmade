import type { UpmadeWidgetClient } from '@upmade/widget/client';
import { cellName, parseRange, rangeName } from '../address';
import { getCellText } from '../cell-text';
import { getAutoWidths } from '../column-width';
import { SpreadsheetError } from '../errors';
import type { SheetLayout } from '../layout';
import { fillIn } from '../locales';
import { hasFormulas, type SheetResults } from '../results';
import { resizeLines, type SheetAxisName } from '../sheet';
import { summarize } from '../summary';
import { setFontFamily } from '../text-width';
import type { SpreadsheetData, SpreadsheetRange, SpreadsheetTypes } from '../types';
import { CellEditor } from './cell-editor';
import { h, isComposing, oncePerFrame, setAttribute } from './dom';
import { GridClipboard } from './grid-clipboard';
import { handleGridKey, moveSelection } from './grid-keys';
import { GridPointer } from './grid-pointer';
import { GridView, type GridMarks } from './grid-view';
import { closePopover, openMenu, type MenuItem } from './popover';
import { cycle, isSingleCell, selectRange, type Direction } from './selection';
import { SheetController } from './sheet-controller';
import { StatusBar } from './status-bar';
import { getShortcut, Toolbar } from './toolbar';

const SUMMARY_DELAY = 500;

export type Exporters = { readonly [format in SpreadsheetTypes['exports']]: (context: { data: SpreadsheetData }) => Promise<Blob> };

/** The whole widget: tools, formula bar, cells and status bar. */
export class SpreadsheetApp {
  private readonly widget: UpmadeWidgetClient<SpreadsheetTypes>;
  private readonly exporters: Exporters;
  private readonly controller: SheetController;
  private readonly grid: GridView;
  private readonly editor: CellEditor;
  private readonly clipboard: GridClipboard;
  private readonly pointer: GridPointer;
  private readonly status: StatusBar;
  private readonly nameBox: HTMLInputElement;
  private readonly live = h('div', { class: 'live', 'aria-live': 'polite' });
  private readonly root: HTMLElement;
  private toolbar: Toolbar;
  private toolbarLocale: string;
  /** The cells that dragging is about to fill. */
  private outline?: SpreadsheetRange;
  private summaryTimer?: ReturnType<typeof setTimeout>;
  private summarized?: SpreadsheetData;
  private wasActive: boolean;
  private readonly requestRender = oncePerFrame(() => this.render());

  constructor(root: HTMLElement, widget: UpmadeWidgetClient<SpreadsheetTypes>, results: SheetResults, exporters: Exporters) {
    this.widget = widget;
    this.exporters = exporters;
    this.wasActive = widget.context.active;
    this.controller = new SheetController(widget, results, {
      onChange: () => this.requestRender(),
      onLayoutChange: (from, to) => this.followLayout(from, to),
      onReveal: ({ top, left }) => this.grid.reveal({ row: top, col: left }),
      onNotice: notice => this.status.showNotice(notice),
    });
    const { controller } = this;
    this.grid = new GridView(
      controller,
      () => this.getMarks(),
      () => this.editor.position(),
    );
    this.editor = new CellEditor({
      controller,
      grid: this.grid,
      onChange: () => this.requestRender(),
      onLeave: direction => this.leaveCell(direction),
    });
    this.clipboard = new GridClipboard(controller, this.editor, () => this.requestRender());
    this.pointer = new GridPointer({
      controller,
      grid: this.grid,
      editor: this.editor,
      onOutline: range => {
        this.outline = range;
        this.requestRender();
      },
      onMenu: point => openMenu(point, controller.texts.lines, this.getContextItems()),
      onAutoSize: (axis, index) => this.autoSize(axis, index),
    });
    this.status = new StatusBar(controller);
    this.nameBox = h('input', { type: 'text', class: 'name-box', autocomplete: 'off', spellcheck: 'false', onkeydown: event => this.handleNameKey(event) });
    this.nameBox.addEventListener('focus', () => this.nameBox.select());
    this.nameBox.addEventListener('blur', () => this.requestRender());
    this.toolbarLocale = controller.locale;
    this.toolbar = this.createToolbar();
    this.grid.root.append(this.editor.cellField.root);
    this.root = h(
      'div',
      { class: 'app' },
      this.toolbar.root,
      h('div', { class: 'formula-bar' }, this.nameBox, this.editor.barField.root),
      this.grid.root,
      this.status.root,
      this.editor.suggestions.root,
      this.live,
    );
    root.append(this.root);
    this.listen();
    this.refreshStyle();
    this.grid.measure();
    this.render();
    this.toolbar.fit();
    this.updateSummary();
    widget.ready();
  }

  // ── Events ──

  private listen(): void {
    const { root, widget } = this;
    root.addEventListener('keydown', event => this.handleKey(event));
    let isTouch = false;
    window.addEventListener('pointerdown', event => (isTouch = event.pointerType === 'touch'), true);
    // The page has the focus after somebody has chosen the widget on the board. A finger would open the phone's keyboard.
    window.addEventListener('focus', () => isTouch || this.takeFocus());
    document.addEventListener('keydown', event => {
      if (event.target === document.body) this.takeFocus();
    });
    window.addEventListener('resize', () => this.resize());
    document.fonts?.ready.then(() => this.resize());
    widget.onContextChange(() => this.handleContext());
    this.grid.root.addEventListener('dragover', event => event.preventDefault());
    this.grid.root.addEventListener('drop', event => this.handleDrop(event));
  }

  private takeFocus(): void {
    if (this.widget.context.active && document.activeElement === document.body) this.editor.focus();
  }

  private resize(): void {
    this.grid.measure();
    this.toolbar.fit();
    this.render();
  }

  private handleContext(): void {
    const { active, locale } = this.widget.context;
    if (this.wasActive && !active) {
      closePopover();
      this.pointer.cancel();
      this.editor.commit();
    }
    this.wasActive = active;
    if (this.toolbarLocale !== locale) {
      this.toolbarLocale = locale;
      const toolbar = this.createToolbar();
      this.toolbar.root.replaceWith(toolbar.root);
      this.toolbar = toolbar;
    }
    this.refreshStyle();
    this.resize();
  }

  private refreshStyle(): void {
    document.documentElement.lang = this.controller.locale;
    setFontFamily(getComputedStyle(this.root).fontFamily || 'sans-serif');
  }

  private handleKey(event: KeyboardEvent): void {
    if (isComposing(event)) return;
    const isCommand = (event.ctrlKey || event.metaKey) && !event.altKey;
    const key = event.key.toLowerCase();
    const isInGrid = event.target === this.editor.cellField.input;
    if (isCommand && (key === 'z' || key === 'y') && event.target !== this.nameBox) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) this.controller.redo();
      else this.controller.undo();
    } else if (event.key === 'F6') {
      event.preventDefault();
      this.focusNextArea(event.shiftKey);
    } else if (event.key === 'Escape' && (this.pointer.cancel() || !isInGrid)) {
      event.preventDefault();
      this.editor.focus();
    } else if (isInGrid && handleGridKey(event, { controller: this.controller, grid: this.grid, editor: this.editor, clipboard: this.clipboard })) {
      event.preventDefault();
    }
  }

  /** F6 goes from the cells to the tools, the name box, the formula bar and back. */
  private focusNextArea(isBackwards: boolean): void {
    const tool = this.toolbar.root.querySelector<HTMLElement>('button:not(:disabled)');
    const areas = [this.editor.cellField.input, tool, this.nameBox, this.editor.barField.input].filter(area => area !== null);
    const current = this.toolbar.root.contains(document.activeElement) ? 1 : areas.indexOf(document.activeElement as HTMLInputElement);
    areas.at((current + (isBackwards ? -1 : 1)) % areas.length)?.focus({ preventScroll: true });
  }

  private handleNameKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || isComposing(event)) return;
    event.preventDefault();
    const { controller } = this;
    try {
      const range = parseRange(this.nameBox.value, controller.layout.rows.length, controller.layout.cols.length);
      controller.select(selectRange(range));
      this.grid.reveal({ row: range.top, col: range.left });
      this.editor.focus();
    } catch (error) {
      if (!(error instanceof SpreadsheetError)) throw error;
      this.nameBox.select();
      controller.notify({ text: controller.texts.notPossible });
    }
  }

  private handleDrop(event: DragEvent): void {
    event.preventDefault();
    const [file] = event.dataTransfer?.files ?? [];
    if (!file || this.controller.isReadOnly) return;
    const { row, col } = this.grid.getHit(event.clientX, event.clientY);
    void this.clipboard.importFile(file, { row, col });
  }

  private leaveCell(direction: Direction | undefined): void {
    const { controller, grid } = this;
    if (direction) moveSelection({ controller, grid }, cycle(controller.selection, direction, controller.layout));
  }

  private followLayout(from: SheetLayout, to: SheetLayout): void {
    this.grid.holdPosition(from);
    this.editor.followLayout(from, to);
    this.clipboard.followLayout(from, to);
  }

  // ── Showing ──

  private render(): void {
    const { controller, widget, root } = this;
    const { active, theme } = widget.context;
    root.classList.toggle('is-active', active);
    root.classList.toggle('is-dark', theme.isDark);
    root.classList.toggle('is-read-only', controller.isReadOnly);
    if (!controller.results.isLoaded && hasFormulas(controller.data)) controller.loadFormulas();
    this.grid.render();
    this.editor.render();
    this.toolbar.render();
    this.status.render();
    const name = this.getSelectionName();
    setAttribute(this.nameBox, 'aria-label', controller.texts.cellName);
    if (document.activeElement !== this.nameBox) this.nameBox.value = name;
    this.announce(name);
    this.scheduleSummary();
  }

  private getSelectionName(): string {
    const { range, active, layout } = this.controller;
    if (this.editor.isOpen || isSingleCell(range)) return cellName(active.row, active.col);
    const name = rangeName(range);
    const isWholeColumns = range.top === 0 && range.bottom === layout.rows.length - 1;
    const isWholeRows = range.left === 0 && range.right === layout.cols.length - 1;
    if (isWholeColumns && !isWholeRows) return name.replace(/\d+/g, '');
    return isWholeRows ? name.replace(/[A-Z]+/g, '') : name;
  }

  private getMarks(): GridMarks {
    const { controller, editor, outline } = this;
    const { range, active, selection, isReadOnly } = controller;
    return {
      selected: this.widget.context.active ? { range, active, kind: selection.kind } : undefined,
      references: editor.references,
      outlined: outline ?? this.clipboard.range,
      hasHandle: !isReadOnly && !editor.isOpen,
    };
  }

  /** Reads out the cell that the arrow keys lead to. */
  private announce(name: string): void {
    const { controller } = this;
    const { active, range, results, locale, texts, activeFormat } = controller;
    if (!this.widget.context.active || this.editor.isOpen) return;
    const shown = getCellText(results.at(active.row, active.col), activeFormat.number, locale)?.text ?? texts.empty;
    const text = isSingleCell(range) ? `${name}, ${shown}` : fillIn(texts.selected, { range: name });
    if (this.live.textContent !== text) this.live.textContent = text;
  }

  private scheduleSummary(): void {
    const { data } = this.controller;
    if (data === this.summarized) return;
    this.summarized = data;
    clearTimeout(this.summaryTimer);
    this.summaryTimer = setTimeout(() => this.updateSummary(), SUMMARY_DELAY);
  }

  private updateSummary(): void {
    clearTimeout(this.summaryTimer);
    this.widget.setSummary(summarize(this.controller.data));
  }

  // ── Menus ──

  private createToolbar(): Toolbar {
    return new Toolbar(this.controller, { getLineItems: () => this.getLineItems(), getFileItems: () => this.getFileItems() });
  }

  private getContextItems(): MenuItem[][] {
    const { controller, clipboard } = this;
    const { texts, isReadOnly } = controller;
    const copy: MenuItem = { text: texts.copy, icon: 'copy', hint: getShortcut('C'), run: () => clipboard.copy(false) };
    if (isReadOnly) return [[copy], this.getExportItems()];
    const { kind } = controller.selection;
    return [
      [
        { text: texts.cut, icon: 'cut', hint: getShortcut('X'), run: () => clipboard.copy(true) },
        copy,
        { text: texts.paste, icon: 'paste', hint: getShortcut('V'), run: () => clipboard.paste() },
      ],
      ...(kind === 'cols' ? [] : [this.getInsertItems('rows')]),
      ...(kind === 'rows' ? [] : [this.getInsertItems('cols')]),
      ...(kind === 'rows' || kind === 'cols' ? [this.getMoveItems(kind)] : []),
      [
        { text: texts.clearContents, run: () => controller.clear() },
        { text: texts.clearFormats, run: () => controller.clearFormats() },
      ],
    ];
  }

  private getLineItems(): MenuItem[][] {
    const { controller } = this;
    const { texts, data } = controller;
    return [
      this.getInsertItems('rows'),
      this.getInsertItems('cols'),
      [
        { text: texts.autoWidth, run: () => this.autoSize('cols') },
        { text: texts.autoHeight, run: () => this.autoSize('rows') },
      ],
      [
        { text: texts.freezeRow, isChecked: data.frozen.row === true, run: () => controller.toggleFrozen('row') },
        { text: texts.freezeColumn, isChecked: data.frozen.col === true, run: () => controller.toggleFrozen('col') },
      ],
    ];
  }

  private getInsertItems(axis: SheetAxisName): MenuItem[] {
    const { controller } = this;
    const { texts } = controller;
    const isOne = controller.getLines(axis).count === 1;
    const isAll = controller.getLines(axis).count === controller.layout[axis].length;
    return axis === 'rows'
      ? [
          { text: isOne ? texts.insertRowAbove : texts.insertRowsAbove, icon: 'rowAbove', isDisabled: isAll, run: () => this.insert(axis, true) },
          { text: isOne ? texts.insertRowBelow : texts.insertRowsBelow, icon: 'rowBelow', isDisabled: isAll, run: () => this.insert(axis, false) },
          { text: isOne ? texts.deleteRow : texts.deleteRows, icon: 'trash', isDisabled: isAll, run: () => controller.deleteLines(axis) },
        ]
      : [
          { text: isOne ? texts.insertColumnLeft : texts.insertColumnsLeft, icon: 'columnLeft', isDisabled: isAll, run: () => this.insert(axis, true) },
          { text: isOne ? texts.insertColumnRight : texts.insertColumnsRight, icon: 'columnRight', isDisabled: isAll, run: () => this.insert(axis, false) },
          { text: isOne ? texts.deleteColumn : texts.deleteColumns, icon: 'trash', isDisabled: isAll, run: () => controller.deleteLines(axis) },
        ];
  }

  private getMoveItems(axis: SheetAxisName): MenuItem[] {
    const { controller } = this;
    const { texts } = controller;
    const { from, count } = controller.getLines(axis);
    const end = controller.layout[axis].length;
    return [
      { text: axis === 'rows' ? texts.moveUp : texts.moveLeft, isDisabled: from === 0, run: () => controller.moveLines(axis, from - 1) },
      { text: axis === 'rows' ? texts.moveDown : texts.moveRight, isDisabled: from + count >= end, run: () => controller.moveLines(axis, from + count + 1) },
      { text: axis === 'rows' ? texts.autoHeight : texts.autoWidth, run: () => this.autoSize(axis) },
    ];
  }

  private getFileItems(): MenuItem[][] {
    return [[{ text: this.controller.texts.importCsv, icon: 'upload', run: () => this.chooseFile() }], this.getExportItems()];
  }

  private getExportItems(): MenuItem[] {
    const { texts } = this.controller;
    return [
      { text: texts.exportCsv, icon: 'file', run: () => void this.export('csv') },
      { text: texts.exportXlsx, icon: 'file', run: () => void this.export('xlsx') },
    ];
  }

  // ── Commands ──

  private insert(axis: SheetAxisName, isBefore: boolean): void {
    this.controller.insert(axis, isBefore);
    this.grid.reveal(this.controller.active, { rows: axis === 'rows', cols: axis === 'cols' });
  }

  /** Fits columns to their content, or gives rows back the height of their text. All selected ones without an `index`. */
  private autoSize(axis: SheetAxisName, index?: number): void {
    const { controller } = this;
    const lines = controller.getLines(axis);
    const isSelected = index === undefined || (controller.selection.kind === axis && index >= lines.from && index < lines.from + lines.count);
    const { from, count } = isSelected ? lines : { from: index, count: 1 };
    if (axis === 'rows') return controller.resize(axis, from, count, null);
    controller.update(data => {
      const widths = getAutoWidths(data, controller.results.show(data), from, count, controller.locale);
      const sizes: { [id: string]: number | null } = {};
      widths.forEach((width, i) => Object.assign(sizes, resizeLines(data, 'cols', from + i, 1, width).widths));
      return { widths: sizes };
    });
  }

  private chooseFile(): void {
    const input = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv' });
    input.addEventListener('change', () => {
      const [file] = input.files ?? [];
      const { top, left } = this.controller.range;
      if (file) void this.clipboard.importFile(file, { row: top, col: left });
    });
    input.click();
  }

  private async export(format: SpreadsheetTypes['exports']): Promise<void> {
    const { controller, widget } = this;
    try {
      const file = await this.exporters[format]({ data: controller.data });
      await widget.files.save(file, `${widget.context.name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'spreadsheet'}.${format}`);
    } catch {
      controller.notify({ text: controller.texts.noFile });
    }
  }
}

