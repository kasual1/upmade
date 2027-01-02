import { newId } from '@upmade/widget/client';
import { MAX_SIZE, MIN_SIZE } from '../limits';
import { fillRange, type SheetAxisName } from '../sheet';
import type { SpreadsheetRange } from '../types';
import type { CellEditor } from './cell-editor';
import { keepFocus } from './dom';
import type { GridHit, GridView } from './grid-view';
import { contains, selectAll, selectCell, selectLines, selectRange, type Selection } from './selection';
import type { SheetController } from './sheet-controller';

/** Less than this is a click. */
const DRAG_DISTANCE = 4;
const SCROLL_SPEED = 0.3;

export interface GridPointerOptions {
  readonly controller: SheetController;
  readonly grid: GridView;
  readonly editor: CellEditor;
  /** Shows the cells that dragging the fill handle will fill. */
  readonly onOutline: (range: SpreadsheetRange | undefined) => void;
  readonly onMenu: (point: { x: number; y: number }) => void;
  readonly onAutoSize: (axis: SheetAxisName, index: number) => void;
}

interface Drag {
  readonly move: (hit: GridHit, event: PointerEvent) => void;
  readonly end?: () => void;
  readonly cancel?: () => void;
  /** Whether the grid scrolls when the pointer leaves it. */
  readonly scrolls?: boolean;
}

/** Selecting, resizing, filling and moving with the mouse, a pen or a finger. */
export class GridPointer {
  private readonly options: GridPointerOptions;
  private drag?: Drag;
  private start = { x: 0, y: 0 };
  private last?: PointerEvent;
  private hasMoved = false;
  private isTouch = false;

  constructor(options: GridPointerOptions) {
    this.options = options;
    const { scroller } = options.grid;
    // Otherwise a click takes the focus from the field that everything is typed into.
    scroller.addEventListener('mousedown', keepFocus);
    scroller.addEventListener('pointerdown', event => this.handleDown(event));
    scroller.addEventListener('pointermove', event => this.handleMove(event));
    scroller.addEventListener('pointerup', () => this.finish(true));
    scroller.addEventListener('pointercancel', () => this.finish(false));
    scroller.addEventListener('click', event => this.isTouch && this.handleTap(event));
    scroller.addEventListener('dblclick', event => this.handleDoubleClick(event));
    scroller.addEventListener('contextmenu', event => this.handleMenu(event));
    // From the Menu key. While somebody types, the browser shows its own menu for text.
    options.editor.cellField.input.addEventListener('contextmenu', event => {
      if (options.editor.isOpen) return;
      event.preventDefault();
      options.onMenu({ x: event.clientX, y: event.clientY });
    });
  }

  /** Ends a drag without its result, e.g. with Escape. */
  public cancel(): boolean {
    const isDragging = this.drag !== undefined;
    this.finish(false);
    return isDragging;
  }

  private handleDown(event: PointerEvent): void {
    const { controller, grid, editor } = this.options;
    const { scroller } = grid;
    this.isTouch = event.pointerType === 'touch';
    // A finger scrolls, and a tap selects when it ends.
    if (this.isTouch || event.button !== 0 || this.isOnScrollbar(event, scroller)) return;
    this.start = { x: event.clientX, y: event.clientY };
    this.hasMoved = false;
    const hit = grid.getHit(event.clientX, event.clientY);
    const target = event.target as HTMLElement;
    if (editor.isOpen && editor.canPick) {
      this.startPicking(hit, event.shiftKey);
      return;
    }
    if (!editor.commit()) return;
    editor.focus();
    if (target.classList.contains('resizer')) this.startResizing(hit, event);
    else if (target.classList.contains('fill-handle')) this.startFilling();
    else if (hit.part === 'corner') controller.select(selectAll(grid.firstCell));
    else if (hit.part === 'cell') this.startSelecting(hit, event.shiftKey);
    else this.startOnHead(hit, event.shiftKey);
  }

  private isOnScrollbar({ clientX, clientY }: MouseEvent, scroller: HTMLElement): boolean {
    const { left, top } = scroller.getBoundingClientRect();
    return clientX - left >= scroller.clientWidth || clientY - top >= scroller.clientHeight;
  }

  private handleMove(event: PointerEvent): void {
    if (!this.drag) return;
    const distance = Math.hypot(event.clientX - this.start.x, event.clientY - this.start.y);
    if (!this.hasMoved && distance < DRAG_DISTANCE) return;
    const { scroller } = this.options.grid;
    if (!this.hasMoved) {
      this.hasMoved = true;
      // From the first move on, because a double click has to reach what is under the pointer.
      scroller.setPointerCapture(event.pointerId);
      if (this.drag.scrolls) requestAnimationFrame(() => this.scrollAlong());
    }
    this.last = event;
    this.drag.move(this.options.grid.getHit(event.clientX, event.clientY), event);
  }

  /** Scrolls while the pointer is outside, faster the further away it is. */
  private scrollAlong(): void {
    if (!this.drag || !this.last) return;
    const { grid } = this.options;
    const { clientX, clientY } = this.last;
    const bounds = grid.scroller.getBoundingClientRect();
    const view = grid.viewport;
    const beyond = (value: number, low: number, size: number) => (value < low ? value - low : Math.max(0, value - low - size + 1));
    const x = beyond(clientX - bounds.left, view.left, view.width);
    const y = beyond(clientY - bounds.top, view.top, view.height);
    if (x !== 0 || y !== 0) {
      grid.scrollBy(x * SCROLL_SPEED, y * SCROLL_SPEED);
      this.drag.move(grid.getHit(clientX, clientY), this.last);
    }
    requestAnimationFrame(() => this.scrollAlong());
  }

  private finish(isDone: boolean): void {
    const { drag } = this;
    this.drag = undefined;
    this.last = undefined;
    if (isDone) drag?.end?.();
    else drag?.cancel?.();
  }

  // ── What a drag does ──

  private startSelecting(hit: GridHit, isExtending: boolean): void {
    const { controller, grid } = this.options;
    const { selection } = controller;
    controller.select(isExtending ? { ...selection, kind: 'cells', focus: hit } : selectCell(hit.row, hit.col));
    grid.reveal(hit);
    this.drag = {
      scrolls: true,
      move: ({ row, col }) => this.extendTo({ ...controller.selection, focus: { row, col } }),
    };
  }

  private extendTo(selection: Selection): void {
    const { focus } = this.options.controller.selection;
    if (focus.row !== selection.focus.row || focus.col !== selection.focus.col) this.options.controller.select(selection);
  }

  /** Selects rows or columns, or moves them if they are selected already. */
  private startOnHead({ part, row, col }: GridHit, isExtending: boolean): void {
    const { controller, grid } = this.options;
    const kind = part === 'row' ? 'rows' : 'cols';
    const at = part === 'row' ? row : col;
    const { selection, range } = controller;
    const first = part === 'row' ? grid.firstCell.col : grid.firstCell.row;
    const select = (from: number, to: number) => controller.select(selectLines(kind, from, to, first));
    if (isExtending) {
      const anchor = part === 'row' ? selection.anchor.row : selection.anchor.col;
      select(anchor, at);
    } else if (selection.kind === kind && contains(range, row, col) && !controller.isReadOnly) {
      this.startMoving(kind, at, select);
      return;
    } else {
      select(at, at);
    }
    const anchor = part === 'row' ? controller.selection.anchor.row : controller.selection.anchor.col;
    this.drag = { scrolls: true, move: hit => select(anchor, part === 'row' ? hit.row : hit.col) };
  }

  private startMoving(axis: SheetAxisName, at: number, select: (from: number, to: number) => void): void {
    const { controller, grid } = this.options;
    const { from, count } = controller.getLines(axis);
    let to: number | undefined;
    this.drag = {
      scrolls: true,
      move: (hit, { clientX, clientY }) => {
        const index = axis === 'rows' ? hit.row : hit.col;
        const box = grid.getBox(hit.row, hit.col);
        const { left, top } = grid.scroller.getBoundingClientRect();
        const isBehind = axis === 'rows' ? clientY - top > box.top + box.height / 2 : clientX - left > box.left + box.width / 2;
        to = index + (isBehind ? 1 : 0);
        grid.showDropLine(axis, to);
      },
      end: () => {
        grid.showDropLine();
        if (to === undefined) select(at, at);
        else if (to < from || to > from + count) controller.moveLines(axis, to);
      },
      cancel: () => grid.showDropLine(),
    };
  }

  /** Changes a width or height, or those of all selected columns or rows. */
  private startResizing({ part, row, col }: GridHit, { clientX, clientY, target }: PointerEvent): void {
    const { controller, grid } = this.options;
    if (controller.isReadOnly) return;
    const isColumn = part === 'col';
    const axis = isColumn ? 'cols' : 'rows';
    const at = this.getResized(target as HTMLElement, isColumn ? col : row);
    const size = isColumn ? grid.getColumnWidth(at) : grid.getRowHeight(at);
    const lines = controller.getLines(axis);
    const isSelected = controller.selection.kind === axis && at >= lines.from && at < lines.from + lines.count;
    const { from, count } = isSelected ? lines : { from: at, count: 1 };
    const group = newId();
    this.drag = {
      move: (_hit, event) => {
        const change = isColumn ? event.clientX - clientX : event.clientY - clientY;
        controller.resize(axis, from, count, Math.round(Math.min(MAX_SIZE, Math.max(MIN_SIZE, size + change))), group);
      },
    };
  }

  /** The resizer reaches over into the next row or column. */
  private getResized(resizer: HTMLElement, hit: number): number {
    const name = resizer.parentElement!.getAttribute('aria-colindex') ?? resizer.parentElement!.parentElement!.getAttribute('aria-rowindex');
    return name ? Number(name) - 2 : hit;
  }

  private startFilling(): void {
    const { controller, onOutline } = this.options;
    if (controller.isReadOnly) return;
    const source = controller.range;
    let target: SpreadsheetRange | undefined;
    this.drag = {
      scrolls: true,
      move: hit => {
        target = getFillTarget(source, hit);
        onOutline(target);
      },
      end: () => {
        onOutline(undefined);
        if (target) this.fill(source, target);
      },
      cancel: () => onOutline(undefined),
    };
  }

  private fill(source: SpreadsheetRange, target: SpreadsheetRange): void {
    const { controller } = this.options;
    if (controller.update(data => fillRange(data, source, target)) === 'failed') return;
    controller.select(
      selectRange({
        top: Math.min(source.top, target.top),
        left: Math.min(source.left, target.left),
        bottom: Math.max(source.bottom, target.bottom),
        right: Math.max(source.right, target.right),
      }),
    );
  }

  /** Fills down as far as the column beside the selection has content. */
  private fillDown(): void {
    const { controller } = this.options;
    const { range } = controller;
    const hasContent = (row: number) => [range.left - 1, range.right + 1].some(col => col >= 0 && controller.isFilled({ row, col }));
    let bottom = range.bottom;
    while (bottom + 1 < controller.layout.rows.length && hasContent(bottom + 1)) bottom++;
    if (bottom > range.bottom) this.fill(range, { ...range, top: range.bottom + 1, bottom });
  }

  private startPicking(hit: GridHit, isExtending: boolean): void {
    const { controller, editor } = this.options;
    const { rows, cols } = controller.layout;
    const active = editor.references.at(-1)?.range;
    const from = isExtending && active ? { ...hit, row: active.top, col: active.left } : hit;
    const pick = ({ row, col }: GridHit) => {
      const range = {
        top: hit.part === 'col' ? 0 : Math.min(from.row, row),
        left: hit.part === 'row' ? 0 : Math.min(from.col, col),
        bottom: hit.part === 'col' ? rows.length - 1 : Math.max(from.row, row),
        right: hit.part === 'row' ? cols.length - 1 : Math.max(from.col, col),
      };
      const isCell = range.top === range.bottom && range.left === range.right;
      editor.pick(range, hit.part === 'col' ? 'columns' : hit.part === 'row' ? 'rows' : isCell ? 'cell' : 'range');
    };
    if (hit.part === 'corner') return;
    pick(hit);
    this.drag = { scrolls: true, move: pick };
  }

  // ── Clicks ──

  private handleTap(event: MouseEvent): void {
    const { controller, grid, editor } = this.options;
    const hit = grid.getHit(event.clientX, event.clientY);
    if (editor.isOpen && editor.canPick && hit.part !== 'corner') {
      this.startPicking(hit, false);
      this.finish(true);
      return;
    }
    const { active } = controller;
    const isAgain = hit.part === 'cell' && active.row === hit.row && active.col === hit.col && !editor.isOpen;
    if (!editor.commit()) return;
    // The first tap doesn't open the keyboard of a phone, the second one does.
    if (isAgain) editor.start();
    else if (hit.part === 'cell') controller.select(selectCell(hit.row, hit.col));
    else if (hit.part === 'corner') controller.select(selectAll(grid.firstCell));
    else controller.select(hit.part === 'row' ? selectLines('rows', hit.row, hit.row, grid.firstCell.col) : selectLines('cols', hit.col, hit.col, grid.firstCell.row));
  }

  private handleDoubleClick(event: MouseEvent): void {
    const { grid, editor, controller, onAutoSize } = this.options;
    if (this.isTouch || this.isOnScrollbar(event, grid.scroller)) return;
    const target = event.target as HTMLElement;
    const hit = grid.getHit(event.clientX, event.clientY);
    if (target.classList.contains('resizer')) {
      onAutoSize(hit.part === 'col' ? 'cols' : 'rows', this.getResized(target, hit.part === 'col' ? hit.col : hit.row));
    } else if (target.classList.contains('fill-handle')) {
      if (!controller.isReadOnly) this.fillDown();
    } else if (hit.part === 'cell' && !editor.isOpen) {
      editor.start();
    }
  }

  private handleMenu(event: MouseEvent): void {
    const { controller, grid, editor, onMenu } = this.options;
    event.preventDefault();
    if (this.isOnScrollbar(event, grid.scroller) || !editor.commit()) return;
    const hit = grid.getHit(event.clientX, event.clientY);
    const { kind } = controller.selection;
    const isInside = contains(controller.range, hit.row, hit.col);
    if (hit.part === 'row' && !(isInside && kind === 'rows')) controller.select(selectLines('rows', hit.row, hit.row, grid.firstCell.col));
    else if (hit.part === 'col' && !(isInside && kind === 'cols')) controller.select(selectLines('cols', hit.col, hit.col, grid.firstCell.row));
    else if (hit.part === 'cell' && !isInside) controller.select(selectCell(hit.row, hit.col));
    editor.focus();
    onMenu({ x: event.clientX, y: event.clientY });
  }
}

/** The cells between a range and the pointer, on the side where it is further away. */
function getFillTarget(source: SpreadsheetRange, { row, col }: GridHit): SpreadsheetRange | undefined {
  const down = row - source.bottom;
  const up = source.top - row;
  const right = col - source.right;
  const left = source.left - col;
  const furthest = Math.max(down, up, right, left);
  if (furthest <= 0) return undefined;
  if (furthest === down) return { ...source, top: source.bottom + 1, bottom: row };
  if (furthest === up) return { ...source, top: row, bottom: source.top - 1 };
  if (furthest === right) return { ...source, left: source.right + 1, right: col };
  return { ...source, left: col, right: source.left - 1 };
}
