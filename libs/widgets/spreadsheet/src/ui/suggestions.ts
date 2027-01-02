import { FUNCTION_NAMES } from '../functions';
import { getLocalFunctions } from '../local-functions';
import { h, keepFocus, setAttribute } from './dom';
import { isInText } from './edit-session';

const MAX_SHOWN = 6;
/** These are values rather than functions. */
const HIDDEN = new Set(['TRUE', 'FALSE']);

export interface FunctionName {
  /** In English, as formulas show it. */
  readonly name: string;
  /** In the person's language, if it has one there. */
  readonly local?: string;
}

/** The start of a function name in front of the caret, if there is one. */
export function findFunctionStart(text: string, caret: number): string | undefined {
  const before = text.slice(0, caret);
  if (!before.startsWith('=') || isInText(before) || /^[\p{L}\d.(]/u.test(text.slice(caret))) return undefined;
  return /(?:^|[^\p{L}\d.$:])(\p{L}[\p{L}\d.]*)$/u.exec(before)?.[1];
}

/** The functions whose name starts with some letters, in English or in the person's language. */
export function findFunctions(start: string, locale: string): FunctionName[] {
  const local = new Map([...getLocalFunctions(locale)].map(([name, english]) => [english, name]));
  const prefix = start.toUpperCase();
  return FUNCTION_NAMES.filter(name => !HIDDEN.has(name) && (name.startsWith(prefix) || local.get(name)?.startsWith(prefix)))
    .slice(0, MAX_SHOWN)
    .map(name => ({ name, local: local.get(name) === name ? undefined : local.get(name) }));
}

/** The list of functions below the field where somebody types a formula. */
export class Suggestions {
  public readonly root = h('div', { class: 'suggestions', id: 'functions', role: 'listbox', hidden: true, onmousedown: keepFocus });
  private readonly onPick: (name: string) => void;
  private shown: readonly FunctionName[] = [];
  /** What Escape has closed. It stays closed until there is something else to suggest. */
  private dismissed: readonly FunctionName[] = [];
  private index = 0;

  constructor(onPick: (name: string) => void) {
    this.onPick = onPick;
  }

  public get isOpen(): boolean {
    return this.shown.length > 0;
  }

  /** Shows functions for a field, or nothing. */
  public show(found: readonly FunctionName[], label: string, input: HTMLElement): void {
    const isDismissed = isSame(found, this.dismissed);
    if (!isDismissed) this.dismissed = [];
    const functions = isDismissed ? [] : found;
    if (!isSame(functions, this.shown)) {
      this.index = 0;
      this.shown = functions;
      this.root.replaceChildren(
        ...functions.map(({ name, local }, i) =>
          h('div', { class: 'suggestion', role: 'option', id: `function-${i}`, onclick: () => this.onPick(name) }, h('span', {}, name), local && h('span', { class: 'local-name' }, local)),
        ),
      );
    }
    this.root.hidden = !this.isOpen;
    setAttribute(this.root, 'aria-label', label);
    setAttribute(input, 'aria-controls', this.isOpen ? 'functions' : undefined);
    this.mark(input);
    if (!this.isOpen) return;
    const app = this.root.parentElement!.getBoundingClientRect();
    const { left, top, bottom } = input.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = this.root;
    const isBelow = bottom + offsetHeight <= app.bottom;
    this.root.style.left = `${Math.max(0, Math.min(left - app.left, app.width - offsetWidth))}px`;
    this.root.style.top = `${isBelow ? bottom - app.top + 2 : Math.max(0, top - app.top - offsetHeight - 2)}px`;
  }

  /** Handles the keys for the list. Returns whether the key was for it. */
  public handleKey(event: KeyboardEvent, input: HTMLElement): boolean {
    if (!this.isOpen || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    const { length } = this.shown;
    if (event.key === 'ArrowDown') this.index = (this.index + 1) % length;
    else if (event.key === 'ArrowUp') this.index = (this.index + length - 1) % length;
    else if (event.key === 'Enter' || event.key === 'Tab') this.onPick(this.shown[this.index].name);
    else if (event.key === 'Escape') this.dismiss(input);
    else return false;
    this.mark(input);
    return true;
  }

  private dismiss(input: HTMLElement): void {
    const { shown } = this;
    this.show([], '', input);
    this.dismissed = shown;
  }

  private mark(input: HTMLElement): void {
    [...this.root.children].forEach((option, i) => setAttribute(option, 'aria-selected', String(i === this.index)));
    setAttribute(input, 'aria-activedescendant', this.isOpen ? `function-${this.index}` : undefined);
  }
}

function isSame(a: readonly FunctionName[], b: readonly FunctionName[]): boolean {
  return a.length === b.length && a.every(({ name }, i) => name === b[i].name);
}
