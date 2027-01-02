type Child = Node | string | null | undefined | false;
type Listeners = { readonly [Event in keyof HTMLElementEventMap as `on${Event}`]?: (event: HTMLElementEventMap[Event]) => void };
type Attributes = { readonly [name: string]: string | number | boolean | undefined | ((event: never) => void) };

/** Creates an element. `on…` adds a listener, everything else is an attribute. `undefined` and `false` leave it out. */
export function h<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  attributes: Listeners & Attributes = {},
  ...children: Child[]
): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') element.addEventListener(name.slice(2), value as EventListener);
    else if (value !== undefined && value !== false) element.setAttribute(name, value === true ? '' : String(value));
  }
  element.append(...children.filter((child): child is Node | string => !!child));
  return element;
}

/** Sets or removes an attribute, without touching the page if nothing changes. */
export function setAttribute(element: Element, name: string, value: string | undefined): void {
  if (value === undefined) element.removeAttribute(name);
  else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

/** Whether an input method uses the key itself. Safari says so for its last key only with the key code 229. */
export function isComposing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Keeps the focus where it is when somebody clicks on an element. The page itself gets it if the board has it. */
export function keepFocus(event: Event): void {
  event.preventDefault();
  if (!document.hasFocus()) window.focus();
}

/** Runs a function in the next frame, once for all calls until then. */
export function oncePerFrame(run: () => void): () => void {
  let isWaiting = false;
  return () => {
    if (isWaiting) return;
    isWaiting = true;
    requestAnimationFrame(() => {
      isWaiting = false;
      run();
    });
  };
}
