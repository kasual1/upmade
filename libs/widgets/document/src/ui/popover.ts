import { h, isComposing, setAttribute } from './dom';
import { icon, type IconName } from './icons';

const GAP = 6;

interface Popover {
  anchor: HTMLElement;
  close(returnsFocus?: boolean): void;
}
let current: Popover | null = null;

export function closePopover(): void {
  current?.close(false);
}

/**
 * Shows `content` next to a button until somebody clicks elsewhere or presses Escape. Calling it again with the same
 * button closes it.
 */
export function openPopover(anchor: HTMLElement, content: HTMLElement): void {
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
    setAttribute(anchor, 'aria-expanded', 'false');
    if (returnsFocus && hadFocus) {
      // An open text keeps its caret this way.
      const target = before instanceof HTMLElement && before.isConnected && before !== document.body ? before : anchor;
      target.focus({ preventScroll: true });
    }
  };
  current = { anchor, close };

  content.classList.add('popover');
  setAttribute(anchor, 'aria-expanded', 'true');
  (anchor.closest('dialog') ?? document.body).append(content);
  position(anchor, content);

  const options = { signal: signal.signal, capture: true };
  const isInside = (target: EventTarget | null) =>
    target instanceof Node && (content.contains(target) || anchor.contains(target));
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
function position(anchor: HTMLElement, content: HTMLElement): void {
  const { left, right, top, bottom } = anchor.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const roomBelow = clientHeight - bottom - 2 * GAP;
  const roomAbove = top - 2 * GAP;
  const isBelow = content.offsetHeight <= roomBelow || roomBelow >= roomAbove;
  content.style.maxHeight = `${Math.max(isBelow ? roomBelow : roomAbove, 80)}px`;
  const { offsetWidth: width, offsetHeight: height } = content;
  const wanted = left + width > clientWidth - GAP ? right - width : left;
  content.style.left = `${Math.max(GAP, Math.min(wanted, clientWidth - width - GAP))}px`;
  content.style.top = `${isBelow ? bottom + GAP : Math.max(GAP, top - GAP - height)}px`;
}

export interface MenuItem {
  text: string;
  icon?: IconName;
  disabled?: boolean;
  isDangerous?: boolean;
  isChecked?: boolean;
  run(): void;
}

/** A menu below a button. The arrow keys move through it. */
export function openMenu(anchor: HTMLElement, items: readonly MenuItem[]): void {
  const buttons = items.map(item =>
    h(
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
      h('span', {}, item.text),
    ),
  );
  const menu = h('div', { className: 'menu', role: 'menu' }, ...buttons);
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
