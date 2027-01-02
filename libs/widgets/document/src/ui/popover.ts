import { h, isComposing, setAttribute } from './dom';
import { icon, type IconName } from './icons';

const GAP = 6;

/** Where a popover goes: next to a button, or at a point on the screen. */
export type PopoverAnchor = HTMLElement | { readonly x: number; readonly y: number };

interface Popover {
  anchor: PopoverAnchor;
  close(returnsFocus?: boolean): void;
}
let current: Popover | null = null;

export function closePopover(): void {
  current?.close(false);
}

/**
 * Shows `content` at its anchor until somebody clicks elsewhere or presses Escape. Calling it again with the same
 * button closes it.
 */
export function openPopover(anchor: PopoverAnchor, content: HTMLElement): void {
  const button = anchor instanceof HTMLElement ? anchor : null;
  const wasOpen = current?.anchor === anchor;
  current?.close();
  if (wasOpen) {
    return;
  }
  const before = document.activeElement;
  const signal = new AbortController();
  const close = (returnsFocus = true) => {
    const hadFocus = content.contains(document.activeElement);
    current = null;
    signal.abort();
    content.remove();
    if (button) {
      setAttribute(button, 'aria-expanded', 'false');
    }
    if (returnsFocus && hadFocus) {
      // An open text keeps its caret this way.
      const target = before instanceof HTMLElement && before.isConnected && before !== document.body ? before : button;
      target?.focus({ preventScroll: true });
    }
  };
  current = { anchor, close };

  content.classList.add('popover');
  if (button) {
    setAttribute(button, 'aria-expanded', 'true');
  }
  (button?.closest('dialog') ?? document.body).append(content);
  position(anchor, content);

  const options = { signal: signal.signal, capture: true };
  const isInside = (target: EventTarget | null) =>
    target instanceof Node && (content.contains(target) || button?.contains(target));
  document.addEventListener('pointerdown', event => !isInside(event.target) && close(false), options);
  document.addEventListener('focusin', event => !isInside(event.target) && close(false), options);
  document.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Escape' && !isComposing(event)) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    },
    options,
  );
  window.addEventListener('resize', () => close(false), options);
  const first =
    content.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]') ??
    content.querySelector<HTMLElement>('button:not(:disabled), input');
  first?.focus();
}

/** Below the anchor if there is room, otherwise above it, and never over the edge. */
function position(anchor: PopoverAnchor, content: HTMLElement): void {
  const isPoint = !(anchor instanceof HTMLElement);
  const { left, right, top, bottom } = isPoint
    ? { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y }
    : anchor.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const roomBelow = clientHeight - bottom - 2 * GAP;
  const roomAbove = top - 2 * GAP;
  const isBelow = content.offsetHeight <= roomBelow || roomBelow >= roomAbove;
  // At a point it may also lie across it, a small widget has no other room.
  const room = isPoint ? clientHeight - 2 * GAP : isBelow ? roomBelow : roomAbove;
  content.style.maxHeight = `${Math.max(room, 80)}px`;
  const { offsetWidth: width, offsetHeight: height } = content;
  const wanted = left + width > clientWidth - GAP ? right - width : left;
  content.style.left = `${Math.max(GAP, Math.min(wanted, clientWidth - width - GAP))}px`;
  const wantedTop = isBelow ? bottom + (isPoint ? 0 : GAP) : top - GAP - height;
  content.style.top = `${Math.max(GAP, isPoint ? Math.min(wantedTop, clientHeight - height - GAP) : wantedTop)}px`;
}

export interface MenuItem {
  text: string;
  icon?: IconName;
  /** Shown at the end of the line, such as the keys that do the same. */
  hint?: string;
  disabled?: boolean;
  isDangerous?: boolean;
  isChecked?: boolean;
  run(): void;
}

/** A menu of groups with a line between them. The arrow keys move through it. */
export function openMenu(anchor: PopoverAnchor, ...groups: (readonly MenuItem[])[]): void {
  const buttons: HTMLButtonElement[] = [];
  const toButton = (item: MenuItem) => {
    const button = h(
      'button',
      {
        type: 'button',
        className: item.isDangerous ? 'menu-item is-dangerous' : 'menu-item',
        role: item.isChecked === undefined ? 'menuitem' : 'menuitemradio',
        'aria-checked': item.isChecked === undefined ? undefined : String(item.isChecked),
        disabled: item.disabled ?? false,
        onclick: () => {
          current?.close();
          item.run();
        },
      },
      item.icon && icon(item.icon),
      h('span', { className: 'menu-text' }, item.text),
      item.hint && h('span', { className: 'menu-hint' }, item.hint),
    );
    buttons.push(button);
    return button;
  };
  const menu = h(
    'div',
    { className: 'menu', role: 'menu' },
    ...groups.flatMap((items, index) => [
      index > 0 && h('div', { className: 'menu-line', role: 'separator' }),
      ...items.map(toButton),
    ]),
  );
  menu.addEventListener('contextmenu', event => event.preventDefault());
  menu.addEventListener('keydown', event => {
    const enabled = buttons.filter(button => !button.disabled);
    const index = enabled.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: -1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      enabled.at(next % enabled.length)?.focus();
    }
  });
  openPopover(anchor, menu);
}
