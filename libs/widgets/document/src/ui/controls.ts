import { newId } from '@upmade/widget/client';
import { h, setAttribute } from './dom';
import { icon, type IconName } from './icons';
import type { Texts } from '../locales';

/**
 * Keeps the focus where it is, so that a click on a button doesn't take it from an open text. The page itself gets it
 * if the board has it, because the next keys are meant for the document.
 */
function keepFocus(event: MouseEvent): void {
  event.preventDefault();
  if (!document.hasFocus()) window.focus();
}

export function iconButton(name: IconName, label: string, onclick: () => void): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', className: 'button', title: label, 'aria-label': label, onclick, onmousedown: keepFocus },
    icon(name),
  );
}

/** A button with a text, which the stylesheet hides if there is little room. */
export function labelledButton(name: IconName, label: string, onclick: () => void): HTMLButtonElement {
  const button = iconButton(name, label, onclick);
  button.classList.add('has-label');
  button.append(h('span', { className: 'label' }, label));
  return button;
}

export function setPressed(button: HTMLButtonElement, isPressed: boolean): void {
  setAttribute(button, 'aria-pressed', String(isPressed));
}

export function markAsMenu(button: HTMLButtonElement): HTMLButtonElement {
  setAttribute(button, 'aria-haspopup', 'true');
  setAttribute(button, 'aria-expanded', 'false');
  button.classList.add('opens-popover');
  return button;
}

export interface Field<V> {
  root: HTMLElement;
  /** `undefined` if the selected elements differ. */
  show(value: V | undefined): void;
}

export interface NumberOptions {
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  placeholder?: string;
  onChange(value: number): void;
  /** Called instead of `onChange` if the field is empty. Without it, an empty field takes its old value back. */
  onClear?(): void;
}

export function numberInput(options: NumberOptions): Field<number> & { root: HTMLInputElement } {
  const { label, min, max, step = 1, placeholder = '', onChange, onClear } = options;
  let shown = '';
  const root = h('input', {
    type: 'number',
    className: 'number',
    min: String(min),
    max: String(max),
    step: 'any',
    placeholder,
    title: label,
    'aria-label': label,
    onchange: () => {
      const value = root.valueAsNumber;
      if (Number.isNaN(value)) {
        if (onClear && !root.validity.badInput) {
          onClear();
        } else {
          root.value = shown;
        }
        return;
      }
      onChange(Math.max(min, Math.min(max, value)));
    },
    onkeydown: event => {
      // `step` would also decide which values are valid, so the arrow keys are handled here.
      const direction = { ArrowUp: 1, ArrowDown: -1 }[event.key];
      if (direction && !root.readOnly) {
        event.preventDefault();
        const value = (root.valueAsNumber || 0) + direction * step * (event.shiftKey ? 10 : 1);
        root.value = String(Math.round(Math.max(min, Math.min(max, value)) * 100) / 100);
        root.dispatchEvent(new Event('change'));
      }
    },
  });
  return {
    root,
    show(value) {
      shown = value === undefined ? '' : String(Math.round(value * 100) / 100);
      if (root.value !== shown) {
        root.value = shown;
      }
    },
  };
}

/** A number with its name in front and its unit behind it, for a popover or a dialog. */
export function numberField(options: NumberOptions): Field<number> & { input: HTMLInputElement } {
  const { root: input, show } = numberInput(options);
  input.removeAttribute('aria-label');
  input.removeAttribute('title');
  const root = h(
    'label',
    { className: 'field' },
    h('span', { className: 'field-label' }, options.label),
    h('span', { className: 'field-value' }, input, h('span', { className: 'unit' }, options.unit ?? '')),
  );
  return { root, input, show };
}

export interface Choice<V extends string> {
  value: V;
  icon: IconName;
  label: string;
}

/** Buttons of which one is pressed. */
export function choiceField<V extends string>(
  label: string,
  choices: readonly Choice<V>[],
  onChange: (value: V) => void,
): Field<V> {
  const buttons = choices.map(choice => iconButton(choice.icon, choice.label, () => onChange(choice.value)));
  return {
    root: h('div', { className: 'choices', role: 'group', 'aria-label': label }, ...buttons),
    show: value => choices.forEach((choice, index) => setPressed(buttons[index], choice.value === value)),
  };
}

const COLORS = [
  ['#000000', '#3f4650', '#7b838f', '#b6bcc5', '#dfe3e8', '#ffffff'],
  ['#c62828', '#e8590c', '#f2b705', '#2b8a3e', '#0b7285', '#1c64d8'],
  ['#f9c9c5', '#fddcc4', '#fdeeb5', '#cdeccf', '#c5e9ef', '#cfe0fb'],
].flat();

/** A palette with a field for any other colour. `allowsNone` adds a button that removes the colour. */
export function colorField(
  label: string,
  texts: Texts,
  onChange: (color: string | null, group: string) => void,
  { allowsNone = false } = {},
): Field<string | null> {
  const swatches = COLORS.map(color => {
    const button = h('button', {
      type: 'button',
      className: 'swatch',
      title: color,
      'aria-label': color,
      onclick: () => onChange(color, newId()),
      onmousedown: keepFocus,
    });
    button.style.setProperty('--color', color);
    return button;
  });
  const none = h(
    'button',
    { type: 'button', className: 'text-button', onclick: () => onChange(null, newId()), onmousedown: keepFocus },
    texts.none,
  );
  let group = newId();
  const input = h('input', {
    type: 'color',
    className: 'color-input',
    onfocus: () => (group = newId()),
    oninput: () => onChange(input.value, group),
  });
  return {
    root: h(
      'div',
      { className: 'color-field', role: 'group', 'aria-label': label },
      h('div', { className: 'swatches' }, ...swatches),
      h(
        'div',
        { className: 'color-more' },
        h('label', { className: 'text-button' }, input, h('span', {}, texts.otherColor)),
        allowsNone && none,
      ),
    ),
    show(color) {
      swatches.forEach((button, index) => setPressed(button, COLORS[index] === color?.toLowerCase()));
      setPressed(none, color === null);
      if (color && document.activeElement !== input) {
        input.value = color;
      }
    },
  };
}

/** A part of a popover, with a heading if it needs one. */
export function section(title: string | undefined, ...children: HTMLElement[]): HTMLElement {
  const heading = title && h('div', { className: 'popover-title' }, title);
  return h('div', { className: 'popover-section' }, heading, ...children);
}
