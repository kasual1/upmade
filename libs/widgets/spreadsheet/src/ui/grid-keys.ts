import { copyRange, pasteClip } from '../sheet';
import type { CellEditor } from './cell-editor';
import type { GridClipboard } from './grid-clipboard';
import type { GridView } from './grid-view';
import { cycle, jump, selectAll, selectCell, selectLines, step, type Cell, type Direction, type Selection } from './selection';
import type { SheetController } from './sheet-controller';

const ARROWS: { readonly [key: string]: Direction } = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

export interface GridKeysOptions {
  readonly controller: SheetController;
  readonly grid: GridView;
  readonly editor: CellEditor;
  readonly clipboard: GridClipboard;
}

/** Handles the keys of a spreadsheet while nobody is typing into a cell. Returns whether the key was one of them. */
export function handleGridKey(event: KeyboardEvent, options: GridKeysOptions): boolean {
  const { controller, grid, editor, clipboard } = options;
  const { selection, layout } = controller;
  const isCommand = event.ctrlKey || event.metaKey;
  const { shiftKey, key } = event;
  const direction = ARROWS[key];
  const moveTo = (cell: Cell, isExtending = shiftKey) => {
    controller.select(isExtending ? { ...selection, focus: cell } : selectCell(cell.row, cell.col));
    grid.reveal(cell, { rows: !isExtending || selection.kind !== 'cols', cols: !isExtending || selection.kind !== 'rows' });
  };
  const from = shiftKey ? selection.focus : selection.active;

  if (direction && !event.altKey) {
    moveTo(isCommand ? jump(from, direction, layout, cell => controller.isFilled(cell)) : step(from, direction, layout));
    return true;
  }
  if (isCommand && !event.altKey) return handleCommand(event, options);
  if (event.altKey) return false;
  switch (key) {
    case 'PageDown':
    case 'PageUp':
      moveTo(step(from, key === 'PageDown' ? 'down' : 'up', layout, grid.pageSize));
      return true;
    case 'Home': {
      const { col } = findStart(controller);
      moveTo({ row: from.row, col: from.col === col ? 0 : col });
      return true;
    }
    case 'End':
      moveTo({ row: from.row, col: findLastInRow(controller, from.row) });
      return true;
    case 'Tab':
      moveSelection(options, cycle(selection, shiftKey ? 'left' : 'right', layout));
      return true;
    case 'Enter': {
      const { top, left, bottom, right } = controller.range;
      if (top === bottom && left === right && !controller.isReadOnly) editor.start();
      else moveSelection(options, cycle(selection, shiftKey ? 'up' : 'down', layout));
      return true;
    }
    case 'F2':
      editor.start();
      return true;
    case 'Delete':
    case 'Backspace':
      controller.clear();
      return true;
    case ' ':
      if (!shiftKey) return false;
      controller.select(selectLines('rows', controller.range.top, controller.range.bottom, selection.active.col));
      return true;
    case 'Escape':
      // Otherwise Escape leaves the widget.
      return clipboard.clearOutline();
    default:
      return false;
  }
}

/** Selects what Enter and Tab lead to. */
export function moveSelection({ controller, grid }: Pick<GridKeysOptions, 'controller' | 'grid'>, selection: Selection): void {
  controller.select(selection);
  grid.reveal(selection.active);
}

function handleCommand(event: KeyboardEvent, { controller, grid }: GridKeysOptions): boolean {
  const { selection, range } = controller;
  switch (event.key.toLowerCase()) {
    case 'a':
      controller.select(selectAll(selection.active));
      return true;
    case ' ':
      controller.select(selectLines('cols', range.left, range.right, selection.active.row));
      return true;
    case 'home':
    case 'end': {
      const cell = event.key === 'Home' ? findStart(controller) : findEnd(controller);
      controller.select(event.shiftKey ? { ...selection, focus: cell } : selectCell(cell.row, cell.col));
      grid.reveal(cell);
      return true;
    }
    case 'b':
      controller.toggleFormat('bold');
      return true;
    case 'i':
      controller.toggleFormat('italic');
      return true;
    case 'u':
      controller.toggleFormat('underline');
      return true;
    case 'd':
    case 'r': {
      // Copies the first row down or the first column to the right.
      const isDown = event.key.toLowerCase() === 'd';
      const { top, left, bottom, right } = range;
      if (isDown && top < bottom) controller.update(data => pasteClip(data, copyRange(data, { top, left, bottom: top, right }), { top: top + 1, left, bottom, right }));
      if (!isDown && left < right) controller.update(data => pasteClip(data, copyRange(data, { top, left, bottom, right: left }), { top, left: left + 1, bottom, right }));
      return true;
    }
    default:
      return false;
  }
}

function findLastInRow(controller: SheetController, row: number): number {
  for (let col = controller.layout.cols.length - 1; col > 0; col--) if (controller.isFilled({ row, col })) return col;
  return 0;
}

/** The first cell that scrolls. The frozen ones are in view anyway. */
function findStart({ data: { frozen } }: SheetController): Cell {
  return { row: frozen.row ? 1 : 0, col: frozen.col ? 1 : 0 };
}

/** The last row and column with content. */
function findEnd({ results }: SheetController): Cell {
  const { bottom, right } = results.usedRange ?? { bottom: 0, right: 0 };
  return { row: bottom, col: right };
}
