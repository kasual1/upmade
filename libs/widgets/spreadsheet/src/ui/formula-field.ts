import { h } from './dom';

/** A part of a text in a colour, such as a reference in a formula. */
export interface ColoredPart {
  readonly start: number;
  readonly end: number;
  /** Counted from 0. */
  readonly color: number;
}

/**
 * A text field that colours parts of its text and grows with it. The text that people see is behind the field, whose own
 * text is transparent.
 */
export class FormulaField {
  public readonly root: HTMLElement;
  public readonly input: HTMLTextAreaElement;
  private readonly text: HTMLElement;
  private shown = '';

  constructor(className: string) {
    this.text = h('div', { class: 'field-text', 'aria-hidden': 'true' });
    this.input = h('textarea', { class: 'field-input', rows: 1, cols: 1, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', wrap: 'soft' });
    this.root = h('div', { class: `field ${className}` }, this.text, this.input);
    this.input.addEventListener('scroll', () => (this.text.scrollTop = this.input.scrollTop));
  }

  public get caret(): readonly [number, number] {
    return [this.input.selectionStart, this.input.selectionEnd];
  }

  public show(text: string, caret?: readonly [number, number], parts: readonly ColoredPart[] = []): void {
    if (this.input.value !== text) {
      this.input.value = text;
      if (caret && document.activeElement === this.input) this.input.setSelectionRange(caret[0], caret[1]);
    }
    const key = `${text}\n${parts.map(({ start, end, color }) => `${start}-${end}:${color}`).join()}`;
    if (key === this.shown) return;
    this.shown = key;
    const nodes: (Node | string)[] = [];
    let position = 0;
    for (const { start, end, color } of parts) {
      nodes.push(text.slice(position, start), h('span', { class: `reference-${color}` }, text.slice(start, end)));
      position = end;
    }
    // A line break at the end has no height of its own.
    this.text.replaceChildren(...nodes, `${text.slice(position)}\u200b`);
  }
}
