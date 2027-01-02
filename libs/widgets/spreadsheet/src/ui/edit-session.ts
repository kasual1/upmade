import { BROKEN_REFERENCE, findReferences, referenceName, resolveReference, type ResolvedReference } from '../formula';
import type { SheetLayout } from '../layout';
import type { SpreadsheetRange } from '../types';

/** A cell reference may follow these. */
const BEFORE_REFERENCE = /[=(,;+\-*/^&<>:{\\]\s*$/;

/**
 * A cell that someone is typing in. It belongs to the ids of its row and column, so it stays the same cell when others
 * change the sheet.
 */
export class EditSession {
  /** The key of the cell, as in `data.cells`. */
  public readonly key: string;
  public readonly initialText: string;
  /** `typing` started with a character: arrow keys leave the cell. In `caret` they move within the text. */
  public mode: 'typing' | 'caret';
  private content: string;
  private selection: readonly [number, number];
  /** Where the reference is that clicking a cell has put into the text. The next click replaces it. */
  private picked?: { readonly start: number; readonly end: number };

  constructor(key: string, initialText: string, mode: 'typing' | 'caret', text = initialText) {
    this.key = key;
    this.initialText = initialText;
    this.mode = mode;
    this.content = text;
    this.selection = [text.length, text.length];
  }

  public get text(): string {
    return this.content;
  }

  public get caret(): readonly [number, number] {
    return this.selection;
  }

  public get isFormula(): boolean {
    return this.content.startsWith('=');
  }

  public get isPicking(): boolean {
    return this.picked !== undefined;
  }

  /** Takes over what was typed. */
  public input(text: string, caret: readonly [number, number]): void {
    if (text !== this.content || caret[0] !== this.selection[0] || caret[1] !== this.selection[1]) this.picked = undefined;
    this.content = text;
    this.selection = caret;
  }

  /** Replaces a part of the text and puts the caret behind it. */
  public replace(start: number, end: number, text: string): void {
    this.content = this.content.slice(0, start) + text + this.content.slice(end);
    this.selection = [start + text.length, start + text.length];
    this.picked = undefined;
  }

  /** Whether clicking a cell puts its name into the formula. */
  public get canPick(): boolean {
    if (!this.isFormula) return false;
    if (this.picked) return true;
    const before = this.content.slice(0, this.selection[0]);
    return BEFORE_REFERENCE.test(before) && !isInText(before);
  }

  /** Puts the name of a range into the formula, in place of the last picked one. */
  public pick(range: SpreadsheetRange, kind: ResolvedReference['kind']): void {
    const { start, end } = this.picked ?? { start: this.selection[0], end: this.selection[1] };
    const name = referenceName({ ...range, kind, fixed: { top: false, left: false, bottom: false, right: false } });
    this.replace(start, end, name);
    this.picked = { start, end: start + name.length };
  }

  /** Adds the `$` signs of the reference at the caret, moves them or removes them, as F4 does in other spreadsheets. */
  public toggleFixed(layout: SheetLayout): void {
    const found = findReferences(this.content, layout).find(({ start, end }) => start <= this.selection[1] && end >= this.selection[0]);
    if (!found || !this.isFormula) return;
    const { top: row, left: col } = found.reference.fixed;
    // B2, $B$2, B$2, $B2
    const [nextRow, nextCol] = !row && !col ? [true, true] : row && col ? [true, false] : row ? [false, true] : [false, false];
    const fixed = { top: nextRow, bottom: nextRow, left: nextCol, right: nextCol };
    this.replace(found.start, found.end, referenceName({ ...found.reference, fixed }));
  }

  /** Keeps the references on their cells after rows or columns were inserted, deleted or moved. */
  public followLayout(from: SheetLayout, to: SheetLayout): void {
    if (!this.isFormula) return;
    let [start, end] = this.selection;
    const picked = this.picked && { ...this.picked };
    let text = '';
    let position = 0;
    for (const { start: first, end: last, reference } of findReferences(this.content, from)) {
      const moved = moveReference(reference, from, to);
      const old = this.content.slice(first, last);
      const name = moved ? referenceName(moved) : BROKEN_REFERENCE;
      if (name === referenceName(reference)) continue;
      const shift = name.length - old.length;
      if (this.selection[0] >= last) start += shift;
      if (this.selection[1] >= last) end += shift;
      if (picked && this.picked!.start >= last) picked.start += shift;
      if (picked && this.picked!.end >= last) picked.end += shift;
      text += this.content.slice(position, first) + name;
      position = last;
    }
    this.content = text + this.content.slice(position);
    this.selection = [start, end];
    this.picked = picked;
  }
}

/** `undefined` if the cells are gone. */
function moveReference({ top, left, bottom, right, fixed, kind }: ResolvedReference, from: SheetLayout, to: SheetLayout): ResolvedReference | undefined {
  const end = (row: number, col: number, rowFixed: boolean, colFixed: boolean) => ({
    row: kind === 'columns' ? '' : from.rows.ids[row],
    col: kind === 'rows' ? '' : from.cols.ids[col],
    rowFixed,
    colFixed,
  });
  return resolveReference(
    { start: end(top, left, fixed.top, fixed.left), end: kind === 'cell' ? undefined : end(bottom, right, fixed.bottom, fixed.right) },
    to,
  );
}

/** Whether the end of a formula is inside quotes. */
export function isInText(formula: string): boolean {
  return (formula.match(/"/g)?.length ?? 0) % 2 === 1;
}
