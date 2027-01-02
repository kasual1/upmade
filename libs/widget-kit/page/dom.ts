type Child = Node | string | null | undefined | false;
type Listeners = { [K in keyof HTMLElementEventMap as `on${K}`]?: (event: HTMLElementEventMap[K]) => void };
type Attributes = { [name: `aria-${string}` | `data-${string}`]: string } & { for?: string; role?: string };
type Props<E> = Partial<Omit<E, 'children' | 'role' | 'style' | keyof Listeners>> & Listeners & Attributes;

/** Creates an element. Properties with a dash, `for` and `role` become attributes. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props<HTMLElementTagNameMap[K]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (/-|^for$|^role$/.test(name)) {
      element.setAttribute(name, String(value));
    } else {
      Reflect.set(element, name, value);
    }
  }
  element.append(...children.filter(child => child !== null && child !== undefined && child !== false));
  return element;
}

export const option = (value: string, label = value) => h('option', { value }, label);

/** A text field for JSON. Tab leaves it, like every other field. */
export const jsonField = (label: string, onchange?: () => void) =>
  h('textarea', { className: 'json', spellcheck: false, 'aria-label': label, oninput: () => onchange?.() });

export const toJson = (value: unknown): string => JSON.stringify(value, null, 2);

/** Reads the JSON of a text field. The error names the line. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    const { message } = error as Error;
    const position = /position (\d+)/.exec(message)?.[1];
    const line = position && !message.includes('line ') ? text.slice(0, Number(position)).split('\n').length : null;
    throw new Error(`This is not valid JSON. ${message}${line ? ` (line ${line})` : ''}`);
  }
}

export const formatNumber = (value: number): string => value.toLocaleString('en');
