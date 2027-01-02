import { rangeName } from '../address';
import { findReferences, isFormula, type ResolvedReference } from '../formula';
import { cellKey, cellPosition, type SheetLayout } from '../layout';
import { fromLocalFormula, toLocalFormula } from '../local-formula';
import { getInputText, setRange } from '../sheet';
import type { SpreadsheetRange } from '../types';
import { parseInput, parseNumberFormat } from '../values';
import { isComposing, setAttribute } from './dom';
import { EditSession, isInText } from './edit-session';
import { FormulaField, type ColoredPart } from './formula-field';
import type { GridMarks, GridView } from './grid-view';
import { step, type Cell, type Direction } from './selection';
import type { SheetController } from './sheet-controller';
import { findFunctions, findFunctionStart, Suggestions } from './suggestions';

const REFERENCE_COLORS = 6;
const ARROWS: { readonly [key: string]: Direction } = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

export interface CellEditorOptions {
  readonly controller: SheetController;
  readonly grid: GridView;
  /** Called when the text or the references in it have changed. */
  readonly onChange: () => void;
  /** Called after a cell was written, with the key that ended it. */
  readonly onLeave: (direction: Direction | undefined) => void;
}

/**
 * Typing into a cell, in the cell itself or in the formula bar. Both show the same text. The field in the cell has the
 * focus all the time, so that typing anything starts a new content, also with input methods.
 */
export class CellEditor {
  public readonly cellField = new FormulaField('cell-field');
  public readonly barField = new FormulaField('bar-field');
  public readonly suggestions = new Suggestions(name => this.insertFunction(name));
  private readonly options: CellEditorOptions;
  private session?: EditSession;
  /** Where picking cells with the arrow keys has got to. */
  private pickCursor?: { readonly anchor: Cell; readonly focus: Cell };
  /** The place of the cell, which stays when somebody deletes it. */
  private place: Cell = { row: 0, col: 0 };

  constructor(options: CellEditorOptions) {
    this.options = options;
    for (const field of [this.cellField, this.barField]) {
      const { input } = field;
      input.addEventListener('compositionstart', () => this.session ?? this.start({ text: '' }));
      input.addEventListener('input', () => this.handleInput(field));
      input.addEventListener('keydown', event => this.handleKey(event, field));
      input.addEventListener('select', () => this.followCaret(field));
      input.addEventListener('click', () => this.followCaret(field));
      input.addEventListener('keyup', () => this.followCaret(field));
    }
    const bar = this.barField.input;
    bar.addEventListener('focus', () => {
      if (this.session) return;
      // A click moves the caret after this.
      bar.setSelectionRange(bar.value.length, bar.value.length);
      this.start({ isInBar: true });
    });
  }

  public get isOpen(): boolean {
    return this.session !== undefined;
  }

  /** Whether clicking a cell puts its name into the formula. */
  public get canPick(): boolean {
    return this.session?.canPick ?? false;
  }

  /** The cells that the formula refers to. */
  public get references(): GridMarks['references'] {
    return this.findReferences().map(({ reference, color }) => ({ range: reference, color }));
  }

  /** Starts typing in the active cell, with its content or with another text. */
  public start({ text, isInBar = false }: { text?: string; isInBar?: boolean } = {}): void {
    const { controller } = this.options;
    if (controller.isReadOnly) return;
    const { row, col } = controller.active;
    const initial = this.getCellText();
    this.place = { row, col };
    this.pickCursor = undefined;
    this.session = new EditSession(cellKey(controller.layout, row, col), initial, text === undefined ? 'caret' : 'typing', text);
    if (!isInBar) this.focus();
    this.options.grid.reveal(controller.active);
    this.update();
  }

  /** Gives the field in the cell the focus without scrolling to it. */
  public focus(): void {
    this.cellField.input.focus({ preventScroll: true });
  }

  /** Writes the text into the cell. Returns `false` if that isn't possible and the editor stays open. */
  public commit(): boolean {
    const { controller } = this.options;
    const { session } = this;
    if (!session) return true;
    if (session.text !== session.initialText) {
      const position = cellPosition(controller.layout, session.key);
      if (!position) {
        controller.notify({ text: controller.texts.cellDeleted, isLasting: true });
        return false;
      }
      const { row, col } = position;
      const text = this.getEnteredText(session);
      if (controller.update(data => setRange(data, row, col, [[text]], controller.locale)) === 'failed') return false;
    }
    this.close();
    return true;
  }

  /** Closes the editor and leaves the cell as it was. */
  public cancel(): void {
    this.options.controller.notify(undefined);
    this.close();
  }

  private close(): void {
    this.session = undefined;
    this.pickCursor = undefined;
    if (document.activeElement === this.barField.input) this.focus();
    this.update();
  }

  /** Puts a range into the formula, in place of the one that was picked last. */
  public pick(range: SpreadsheetRange, kind: ResolvedReference['kind']): void {
    this.pickCursor = { anchor: { row: range.top, col: range.left }, focus: { row: range.bottom, col: range.right } };
    this.session?.pick(range, kind);
    this.update();
  }

  /** Keeps the editor at its cell and the references at theirs. */
  public followLayout(from: SheetLayout, to: SheetLayout): void {
    if (!this.session) return;
    this.session.followLayout(from, to);
    this.pickCursor = undefined;
    const position = cellPosition(to, this.session.key);
    if (position) this.place = position;
    else this.options.controller.notify({ text: this.options.controller.texts.cellDeleted, isLasting: true });
  }

  /** Shows a new text at once, because the next key may come before the next frame. */
  private update(): void {
    this.showText();
    this.options.onChange();
  }

  private showText(): void {
    const { session } = this;
    const parts = this.findReferences();
    this.cellField.show(session?.text ?? '', session?.caret, parts);
    this.barField.show(session?.text ?? this.getCellText(), session?.caret, parts);
  }

  /** Shows the text in both fields and moves the one in the cell to its place. */
  public render(): void {
    const { controller } = this.options;
    const { session } = this;
    const { texts, isReadOnly } = controller;
    this.showText();
    this.cellField.root.classList.toggle('is-open', session !== undefined);
    this.barField.input.readOnly = isReadOnly;
    this.cellField.input.readOnly = isReadOnly;
    const { row, col } = controller.active;
    const name = rangeName({ top: row, left: col, bottom: row, right: col });
    for (const { input } of [this.cellField, this.barField]) setAttribute(input, 'aria-label', `${texts.content} ${name}`);
    this.position();
    this.showSuggestions();
    if (session?.isFormula) controller.loadFormulas();
  }

  private showSuggestions(): void {
    const { locale, texts } = this.options.controller;
    const { session } = this;
    const field = document.activeElement === this.barField.input ? this.barField : this.cellField;
    const start = session && session.caret[0] === session.caret[1] && !session.isPicking ? findFunctionStart(session.text, session.caret[0]) : undefined;
    this.suggestions.show(start ? findFunctions(start, locale) : [], texts.functions, field.input);
  }

  /** Moves the field in the cell along while scrolling, and keeps it in view. */
  public position(): void {
    const { controller, grid } = this.options;
    const { row, col } = this.session ? this.place : controller.active;
    const last = { row: Math.min(row, controller.layout.rows.length - 1), col: Math.min(col, controller.layout.cols.length - 1) };
    const box = grid.getBox(last.row, last.col);
    const view = grid.viewport;
    const left = Math.max(Math.min(box.left, view.left + view.width - 24), 0);
    const top = Math.max(Math.min(box.top, view.top + view.height - 24), 0);
    const { style } = this.cellField.root;
    style.left = `${left - 1}px`;
    style.top = `${top - 1}px`;
    style.minWidth = `${Math.min(box.width, view.left + view.width - left) + 1}px`;
    style.maxWidth = `${Math.max(view.left + view.width - left, 96)}px`;
    style.minHeight = `${box.height + 1}px`;
    style.maxHeight = `${Math.max(view.top + view.height - top, 24)}px`;
  }

  /** The content of the active cell as people type it. */
  private getCellText(): string {
    const { controller } = this.options;
    const text = getInputText(controller.data, controller.active.row, controller.active.col, controller.locale);
    return isFormula(text) ? toLocalFormula(text, controller.locale) : text;
  }

  /** The text in the form in which the model takes it, with what people leave out. */
  private getEnteredText(session: EditSession): string {
    const { locale, activeFormat } = this.options.controller;
    const { text } = session;
    if (session.isFormula && text.trim().length > 1) {
      const english = fromLocalFormula(isInText(text) ? `${text}"` : text, locale).trimEnd();
      const unquoted = english.replace(/"[^"]*"/g, '');
      const missing = (unquoted.match(/\(/g)?.length ?? 0) - (unquoted.match(/\)/g)?.length ?? 0);
      return english + ')'.repeat(Math.max(0, missing));
    }
    const isPercent = activeFormat.number && parseNumberFormat(activeFormat.number)?.kind === 'percent';
    const parsed = isPercent ? parseInput(text, locale) : undefined;
    return typeof parsed?.value === 'number' && !parsed.number ? `${text.trim()}%` : text;
  }

  private findReferences(): (ColoredPart & { readonly reference: ResolvedReference })[] {
    if (!this.session?.isFormula) return [];
    const colors = new Map<string, number>();
    return findReferences(this.session.text, this.options.controller.layout).map(({ start, end, reference }) => {
      const name = rangeName(reference);
      if (!colors.has(name)) colors.set(name, colors.size % REFERENCE_COLORS);
      return { start, end, reference, color: colors.get(name)! };
    });
  }

  private insertFunction(name: string): void {
    const { session } = this;
    if (!session) return;
    const end = session.caret[0];
    const start = end - (findFunctionStart(session.text, end)?.length ?? 0);
    session.replace(start, end, `${name}(`);
    this.update();
  }

  // ── Input ──

  private handleInput(field: FormulaField): void {
    if (!this.session) {
      this.start({ text: field.input.value });
      return;
    }
    this.session.input(field.input.value, field.caret);
    this.update();
  }

  private followCaret(field: FormulaField): void {
    const { session } = this;
    if (!session || document.activeElement !== field.input || field.input.value !== session.text) return;
    const [start, end] = field.caret;
    if (start === session.caret[0] && end === session.caret[1]) return;
    session.input(session.text, [start, end]);
    this.update();
  }

  private handleKey(event: KeyboardEvent, field: FormulaField): void {
    const { session } = this;
    // An input method uses Enter and the arrow keys itself.
    if (!session || isComposing(event)) return;
    // Everything else on the page is for the time when nobody types.
    event.stopPropagation();
    this.followCaret(field);
    // The list may still be the one for the text before the last key.
    if (this.suggestions.isOpen) this.showSuggestions();
    if (this.suggestions.handleKey(event, field.input)) return event.preventDefault();
    const isCommand = event.ctrlKey || event.metaKey;
    const direction = ARROWS[event.key];
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancel();
    } else if (event.key === 'Enter' && (event.altKey || isCommand)) {
      event.preventDefault();
      session.replace(...session.caret, '\n');
      this.update();
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      this.leave(event.key === 'Enter' ? (event.shiftKey ? 'up' : 'down') : event.shiftKey ? 'left' : 'right');
    } else if (event.key === 'F2') {
      event.preventDefault();
      session.mode = session.mode === 'typing' ? 'caret' : 'typing';
    } else if (event.key === 'F4') {
      event.preventDefault();
      session.toggleFixed(this.options.controller.layout);
      this.update();
    } else if (direction && session.mode === 'typing' && !isCommand && !event.altKey && field === this.cellField) {
      if (session.canPick) {
        event.preventDefault();
        this.pickNext(direction, event.shiftKey);
      } else if (!event.shiftKey) {
        event.preventDefault();
        this.leave(direction);
      }
    }
  }

  private leave(direction: Direction): void {
    if (this.commit()) this.options.onLeave(direction);
  }

  /** Picks the next cell in a direction, or extends the picked range. */
  private pickNext(direction: Direction, isExtending: boolean): void {
    const { controller, grid } = this.options;
    const from = this.pickCursor ?? { anchor: this.place, focus: this.place };
    const focus = step(isExtending ? from.focus : from.anchor, direction, controller.layout);
    const anchor = isExtending && this.pickCursor ? from.anchor : focus;
    const range = {
      top: Math.min(anchor.row, focus.row),
      left: Math.min(anchor.col, focus.col),
      bottom: Math.max(anchor.row, focus.row),
      right: Math.max(anchor.col, focus.col),
    };
    this.pick(range, anchor.row === focus.row && anchor.col === focus.col ? 'cell' : 'range');
    this.pickCursor = { anchor, focus };
    grid.reveal(focus);
  }
}
