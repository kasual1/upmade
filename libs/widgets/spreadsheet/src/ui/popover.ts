import { h, keepFocus, setAttribute } from './dom';
import { icon, type IconName } from './icons';

const GAP = 4;
const EDGE = 6;

/** Where a popover goes: next to an element, or at a point of the page. */
export type PopoverAnchor = HTMLElement | { readonly x: number; readonly y: number };

interface OpenPopover {
  readonly anchor: PopoverAnchor;
  /** What had the focus before. */
  readonly origin: Element | null;
  readonly close: (returnsFocus?: boolean) => void;
}
let current: OpenPopover | undefined;

export function closePopover(returnsFocus = false): void {
  current?.close(returnsFocus);
}

/** Shows `content` until somebody clicks elsewhere or presses Escape. The same button closes it again. */
export function openPopover(anchor: PopoverAnchor, content: HTMLElement, onClose?: () => void): void {
  const button = anchor instanceof HTMLElement ? anchor : undefined;
  const isSame = button !== undefined && current?.anchor === button;
  const origin = current?.origin ?? document.activeElement;
  // The button may be in the popover that is about to close.
  const box = button?.getBoundingClientRect() ?? toBox(anchor as { x: number; y: number });
  current?.close();
  if (isSame) return;
  const controller = new AbortController();
  const close = (returnsFocus = true) => {
    current = undefined;
    controller.abort();
    const hadFocus = content.contains(document.activeElement);
    content.remove();
    if (button) setAttribute(button, 'aria-expanded', 'false');
    if (returnsFocus && hadFocus) (origin as HTMLElement | null)?.focus({ preventScroll: true });
    onClose?.();
  };
  current = { anchor, origin, close };
  content.classList.add('popover');
  if (button) setAttribute(button, 'aria-expanded', 'true');
  (document.querySelector('.app') ?? document.body).append(content);
  place(box, content, button === undefined);

  const options = { signal: controller.signal, capture: true };
  const closeOutside = ({ target }: Event) => {
    if (!content.contains(target as Node) && !button?.contains(target as Node)) close(false);
  };
  document.addEventListener('pointerdown', closeOutside, options);
  document.addEventListener('focusin', closeOutside, options);
  window.addEventListener('resize', () => close(false), { signal: controller.signal });
  // When somebody clicks on the board outside the widget. The browser's color picker may take the focus too.
  window.addEventListener('blur', () => document.activeElement?.matches('[type=color]') || close(false), { signal: controller.signal });
  content.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  content.querySelector<HTMLElement>('button:not(:disabled), input')?.focus({ preventScroll: true });
}

type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

function toBox({ x, y }: { readonly x: number; readonly y: number }): Box {
  return { left: x, right: x, top: y - GAP, bottom: y - GAP };
}

/** Below the anchor if there is room, otherwise above it, and never over the edge of the page. */
function place({ left, right, top, bottom }: Box, content: HTMLElement, mayCover: boolean): void {
  const { clientWidth, clientHeight } = document.documentElement;
  const roomBelow = clientHeight - bottom - GAP - EDGE;
  const roomAbove = top - GAP - EDGE;
  const isBelow = content.offsetHeight <= roomBelow || roomBelow >= roomAbove;
  // A menu at a point may also lie across it, a small widget has no other room.
  const room = mayCover ? clientHeight - 2 * EDGE : isBelow ? roomBelow : roomAbove;
  content.style.maxHeight = `${Math.max(room, 96)}px`;
  const { offsetWidth: width, offsetHeight: height } = content;
  const x = left + width > clientWidth - EDGE ? right - width : left;
  const y = isBelow ? bottom + GAP : top - GAP - height;
  content.style.left = `${Math.max(EDGE, Math.min(x, clientWidth - width - EDGE))}px`;
  content.style.top = `${Math.max(EDGE, Math.min(y, clientHeight - height - EDGE))}px`;
}

export interface MenuItem {
  readonly text: string;
  readonly icon?: IconName;
  /** Shown at the end of the line. */
  readonly hint?: string;
  readonly isDisabled?: boolean;
  /** Gives the item a check mark that is on or off. */
  readonly isChecked?: boolean;
  readonly run: () => void;
}

/** A menu of groups with a line between them. The arrow keys move through it. */
export function openMenu(anchor: PopoverAnchor, label: string, groups: readonly (readonly MenuItem[])[]): void {
  const buttons: HTMLButtonElement[] = [];
  const toButton = (item: MenuItem) => {
    const button = h(
      'button',
      {
        type: 'button',
        class: 'menu-item',
        role: item.isChecked === undefined ? 'menuitem' : 'menuitemcheckbox',
        'aria-checked': item.isChecked === undefined ? undefined : String(item.isChecked),
        disabled: item.isDisabled,
        tabindex: -1,
        onclick: () => {
          current?.close();
          item.run();
        },
      },
      h('span', { class: 'menu-icon' }, item.isChecked ? icon('check') : item.icon && icon(item.icon)),
      h('span', { class: 'menu-text' }, item.text),
      item.hint && h('span', { class: 'menu-hint' }, item.hint),
    );
    buttons.push(button);
    return button;
  };
  const menu = h('div', { class: 'menu', role: 'menu', 'aria-label': label, onmousedown: keepFocus, oncontextmenu: event => event.preventDefault() });
  for (const group of groups.filter(({ length }) => length > 0)) {
    if (menu.childElementCount > 0) menu.append(h('div', { class: 'menu-line', role: 'separator' }));
    menu.append(...group.map(toButton));
  }
  menu.addEventListener('keydown', event => {
    const enabled = buttons.filter(button => !button.disabled);
    const index = enabled.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: -1, Tab: index + (event.shiftKey ? -1 : 1) }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    enabled.at(next % enabled.length)?.focus({ preventScroll: false });
  });
  openPopover(anchor, menu);
}
