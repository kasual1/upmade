type Child = Node | string | null | undefined | false;

type Listeners = { [Event in keyof HTMLElementEventMap as `on${Event}`]?: (event: HTMLElementEventMap[Event]) => void };
type Attributes = { [name: `aria-${string}` | `data-${string}`]: string | undefined; role?: string };
type Properties<Tag extends keyof HTMLElementTagNameMap> = Partial<
  Omit<HTMLElementTagNameMap[Tag], 'style' | 'role' | keyof Listeners>
>;

/** Creates an element. `on…` adds a listener, `aria-…`, `data-…` and `role` are attributes, the rest are properties. */
export function h<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  options: Properties<Tag> & Listeners & Attributes = {},
  ...children: Child[]
): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(options)) {
    if (name.startsWith('on')) {
      element.addEventListener(name.slice(2), value as EventListener);
    } else if (/^(?:aria-|data-|role$)/.test(name)) {
      setAttribute(element, name, value as string | undefined);
    } else {
      (element as unknown as { [name: string]: unknown })[name] = value;
    }
  }
  element.append(...children.filter((child): child is Node | string => !!child));
  return element;
}

export function setAttribute(element: Element, name: string, value: string | undefined): void {
  if (value === undefined) {
    element.removeAttribute(name);
  } else if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value);
  }
}

/**
 * Makes `nodes` the children of `parent`, in this order. A node with the focus isn't moved, because that would take
 * its focus away; the others move around it.
 */
export function arrange(parent: Element, nodes: readonly Element[]): void {
  const wanted = new Set(nodes);
  Array.from(parent.children)
    .filter(child => !wanted.has(child))
    .forEach(child => child.remove());
  if (!nodes.length) {
    return;
  }
  const focused = nodes.findIndex(node => node.parentElement === parent && node.contains(document.activeElement));
  const fixed = Math.max(0, focused);
  if (nodes[fixed].parentElement !== parent) {
    parent.prepend(nodes[fixed]);
  }
  for (let index = fixed - 1; index >= 0; index--) {
    if (nodes[index].nextElementSibling !== nodes[index + 1]) {
      nodes[index + 1].before(nodes[index]);
    }
  }
  for (let index = fixed + 1; index < nodes.length; index++) {
    if (nodes[index].previousElementSibling !== nodes[index - 1]) {
      nodes[index - 1].after(nodes[index]);
    }
  }
}

export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Whether an input method uses the key itself. Safari says so for its last key only with the key code 229. */
export function isComposing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Whether keys that are pressed in `target` belong to a text field. */
export function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('textarea, select, input:not([type=button], [type=color])'))
  );
}
