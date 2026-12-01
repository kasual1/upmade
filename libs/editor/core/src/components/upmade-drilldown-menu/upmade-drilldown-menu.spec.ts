jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  Watch: () => () => {},
  Event: () => () => {},
  Method: () => () => {},
  Element: () => () => {},
  Host: (props: any, children: any[]) => ({ type: 'Host', props, children }),
  h: (type: any, props: any, ...children: any[]) => ({ type, props, children }),
}));

import type { IUpmadeMenuItem } from '@upmade/core';
import { UpmadeDrilldownMenu } from './upmade-drilldown-menu';

/**
 * Renders the component's vnodes into real (mock) DOM, since the specs compile with ts-jest and cannot boot
 * components with newSpecPage. Each render replaces the previous DOM, then runs componentDidRender.
 */
function mount(component: UpmadeDrilldownMenu, root: HTMLElement): void {
  const refs: Array<[(el: HTMLElement) => void, HTMLElement]> = [];
  const create = (vnode: any): Node[] => {
    if (vnode === null || vnode === undefined || vnode === false || vnode === true) return [];
    if (Array.isArray(vnode)) return vnode.flatMap(create);
    if (typeof vnode !== 'object') return [document.createTextNode(String(vnode))];
    if (typeof vnode.type === 'function') return create(vnode.children);

    const el = document.createElement(vnode.type);
    Object.entries(vnode.props ?? {}).forEach(([name, value]: [string, any]) => {
      if (name === 'key' || value === undefined || value === null || value === false) return;
      if (name === 'ref') return refs.push([value, el]);
      if (name === 'class') {
        el.className = typeof value === 'string' ? value : Object.keys(value).filter(cls => value[cls]).join(' ');
      } else if (name === 'style') {
        Object.entries(value).forEach(([prop, val]) => el.style.setProperty(prop.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`), String(val)));
      } else if (/^on[A-Z]/.test(name)) {
        el.addEventListener(name.slice(2).toLowerCase(), value);
      } else {
        el.setAttribute(name === 'tabIndex' ? 'tabindex' : name, value === true ? '' : String(value));
      }
    });
    create(vnode.children).forEach(child => el.appendChild(child));
    return [el];
  };

  root.innerHTML = '';
  create(component.render()).forEach(node => root.appendChild(node));
  refs.forEach(([ref, el]) => ref(el));
  component.componentDidRender();
}

describe('upmade-drilldown-menu', () => {
  const leafA: IUpmadeMenuItem = { id: 'a', label: 'Leaf A' };
  const deepLeaf: IUpmadeMenuItem = { id: 'deep-leaf', label: 'Deep leaf' };
  const inner: IUpmadeMenuItem = { id: 'inner', label: 'Inner', children: [deepLeaf] };
  const childLeaf: IUpmadeMenuItem = { id: 'child-leaf', label: 'Child leaf' };
  const disabledChild: IUpmadeMenuItem = { id: 'child-disabled', label: 'Disabled child', isDisabled: true };
  const group: IUpmadeMenuItem = { id: 'group', label: 'Group', icon: 'image', children: [disabledChild, childLeaf, inner] };
  const disabledLeaf: IUpmadeMenuItem = { id: 'disabled', label: 'Disabled', isDisabled: true };
  const items = [leafA, group, disabledLeaf];

  let component: UpmadeDrilldownMenu;
  let root: HTMLElement;
  let selected: jest.Mock;
  const render = () => mount(component, root);

  beforeEach(() => {
    root = document.createElement('div');
    document.body.appendChild(root);
    component = new UpmadeDrilldownMenu();
    component.host = root;
    component.items = items;
    component.backLabel = 'Zurück';
    selected = jest.fn();
    component.itemSelect = { emit: selected } as any;
    render();
  });

  afterEach(() => {
    component.disconnectedCallback();
    root.remove();
  });

  const setItems = (next: IUpmadeMenuItem[]) => {
    component.items = next;
    component.onItemsChange();
    render();
  };

  /** The shown level; a level that is sliding out is rendered too, but marked `leaving`. */
  const currentLevel = () => root.querySelector('.drilldown-level.current') as HTMLElement;
  const rows = () => Array.from(currentLevel().querySelectorAll('.drilldown-item')) as HTMLElement[];
  const row = (id: string) => currentLevel().querySelector(`[data-testid="menu-item-${id}"]`) as HTMLElement;
  const backButton = () => currentLevel().querySelector('.drilldown-back') as HTMLElement;
  const labels = () => rows().map(el => el.querySelector('.drilldown-item-label').textContent);
  const animationEnd = (el: HTMLElement, animationName: string) => {
    const event = new Event('animationend', { bubbles: true });
    Object.defineProperty(event, 'animationName', { value: animationName });
    el.dispatchEvent(event);
  };
  const click = async (el: HTMLElement) => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    render();
  };
  const key = async (el: HTMLElement, keyName: string) => {
    const event = new KeyboardEvent('keydown', { key: keyName, bubbles: true, composed: true, cancelable: true });
    el.dispatchEvent(event);
    render();
    return event;
  };
  /**
   * Records what gets focused, as `data-testid` (or class for the back button), since every render replaces the DOM
   * and the mock document does not track focus.
   */
  const spyOnFocus = () => {
    const focused: string[] = [];
    focusSpy = jest.spyOn(Object.getPrototypeOf(document.createElement('button')), 'focus').mockImplementation(function (this: HTMLElement) {
      focused.push(this.getAttribute('data-testid') ?? this.className);
    });
    return focused;
  };
  const id = (el: HTMLElement) => el.getAttribute('data-testid') ?? el.className;
  let focusSpy: jest.SpyInstance | undefined;
  afterEach(() => {
    focusSpy?.mockRestore();
    focusSpy = undefined;
  });

  it('renders the root items in a menu, with no back button', () => {
    expect(currentLevel().querySelector('[role="menu"]')).not.toBeNull();
    expect(labels()).toEqual(['Leaf A', 'Group', 'Disabled']);
    expect(backButton()).toBeNull();
  });

  it('colours only the icon with iconColor, and icon and label with color', () => {
    component.items = [
      { id: 'pink', label: 'Pink', icon: 'bot', iconColor: '#FF6AB5' },
      { id: 'red', label: 'Red', icon: 'bot', color: '#ff0000' },
    ];
    component.onItemsChange();
    render();
    const [pink, red] = Array.from(root.querySelectorAll<HTMLElement>('.drilldown-item'));
    expect(pink.querySelector<HTMLElement>('upmade-icon').style.getPropertyValue('--upmade-icon-color')).toBe('#FF6AB5');
    expect(pink.querySelector<HTMLElement>('.drilldown-item-label').style.color).toBe('');
    expect(red.querySelector<HTMLElement>('upmade-icon').style.getPropertyValue('--upmade-icon-color')).toBe('#ff0000');
    expect(red.querySelector<HTMLElement>('.drilldown-item-label').style.color).not.toBe('');
  });

  it('shows an image in place of the icon with iconSrc', () => {
    component.items = [{ id: 'pink', label: 'Pink', icon: 'bot', iconSrc: 'data:image/svg+xml,face' }];
    component.onItemsChange();
    render();
    const pink = root.querySelector<HTMLElement>('.drilldown-item');
    expect(pink.querySelector('img.drilldown-item-image').getAttribute('src')).toBe('data:image/svg+xml,face');
    expect(pink.querySelector('upmade-icon')).toBeNull();
  });

  it('marks parents and disabled items for assistive technology', () => {
    expect(row('group').getAttribute('aria-haspopup')).toBe('menu');
    expect(row('group').getAttribute('aria-expanded')).toBe('false');
    expect(row('group').querySelector('upmade-icon.drilldown-chevron').getAttribute('name')).toBe('chevronRight');
    expect(row('a').hasAttribute('aria-haspopup')).toBe(false);
    expect(row('a').querySelector('.drilldown-chevron')).toBeNull();
    expect(row('disabled').getAttribute('aria-disabled')).toBe('true');
    expect(row('disabled').getAttribute('tabindex')).toBe('-1');
    expect(row('disabled').hasAttribute('disabled')).toBe(true);
    expect(row('a').hasAttribute('disabled')).toBe(false);
    expect(row('a').getAttribute('tabindex')).toBe('0');
  });

  it('shows an item with isChecked as a checkbox with a check mark only while checked', () => {
    setItems([
      { id: 'on', label: 'On', isChecked: true },
      { id: 'off', label: 'Off', isChecked: false },
      leafA,
    ]);
    expect(row('on').getAttribute('role')).toBe('menuitemcheckbox');
    expect(row('on').getAttribute('aria-checked')).toBe('true');
    expect(row('on').querySelector('upmade-icon.drilldown-check').classList.contains('checked')).toBe(true);
    // An unchecked item keeps its (hidden) check mark, so the menu keeps its width as it toggles.
    expect(row('off').getAttribute('role')).toBe('menuitemcheckbox');
    expect(row('off').getAttribute('aria-checked')).toBe('false');
    expect(row('off').querySelector('upmade-icon.drilldown-check').classList.contains('checked')).toBe(false);
    expect(row('a').getAttribute('role')).toBe('menuitem');
    expect(row('a').hasAttribute('aria-checked')).toBe(false);
    expect(row('a').querySelector('.drilldown-check')).toBeNull();
  });

  it('emits itemSelect with a null parent for a root leaf', async () => {
    await click(row('a'));
    expect(selected).toHaveBeenCalledTimes(1);
    expect(selected).toHaveBeenCalledWith({ item: leafA, parent: null });
  });

  it('does not emit for disabled items', async () => {
    await click(row('disabled'));
    expect(selected).not.toHaveBeenCalled();
    expect(labels()).toEqual(['Leaf A', 'Group', 'Disabled']);
  });

  it('drills into a parent without emitting, showing its children under a back header', async () => {
    await click(row('group'));

    expect(selected).not.toHaveBeenCalled();
    expect(labels()).toEqual(['Disabled child', 'Child leaf', 'Inner']);
    // The accessible name keeps the visible parent label (label in name).
    expect(backButton().getAttribute('aria-label')).toBe('Zurück, Group');
    expect(backButton().querySelector('upmade-icon').getAttribute('name')).toBe('chevronLeft');
    expect(backButton().textContent).toContain('Group');
    expect(currentLevel().querySelector('[role="menu"]').getAttribute('aria-label')).toBe('Group');
  });

  it('renders the back button as the first menuitem of the level menu', async () => {
    await click(row('group'));
    const menu = currentLevel().querySelector('[role="menu"]');
    expect(backButton().parentElement).toBe(menu);
    expect(backButton().getAttribute('role')).toBe('menuitem');
    expect(menu.querySelector('[role="menuitem"]')).toBe(backButton());
  });

  it('keeps the levels at the bottom while the height animates when a portal opened the menu above its anchor', async () => {
    const viewport = () => root.querySelector('.drilldown-viewport');
    await click(row('group'));
    expect(viewport().classList.contains('grows-up')).toBe(false);

    const wrapper = document.createElement('div');
    wrapper.setAttribute('data-upmade-portal-placement', 'above');
    document.body.appendChild(wrapper);
    wrapper.appendChild(root);
    await click(backButton());
    expect(viewport().classList.contains('grows-up')).toBe(true);

    wrapper.setAttribute('data-upmade-portal-placement', 'below');
    await click(row('group'));
    expect(viewport().classList.contains('grows-up')).toBe(false);
    wrapper.remove();
  });

  it('keeps the level it leaves out of reach while it slides out, and slides in the shown one', async () => {
    await click(row('group'));
    const leaving = root.querySelector('.drilldown-level.leaving') as HTMLElement;
    expect(leaving).not.toBeNull();
    expect(leaving.classList.contains('leave-forward')).toBe(true);
    expect(leaving.getAttribute('aria-hidden')).toBe('true');
    // Disabled too, so the portal's focus trap does not count them while they slide out.
    const leavingButtons = Array.from(leaving.querySelectorAll('button'));
    expect(leavingButtons.length).toBeGreaterThan(0);
    leavingButtons.forEach(el => {
      expect(el.getAttribute('tabindex')).toBe('-1');
      expect(el.hasAttribute('disabled')).toBe(true);
    });
    expect(row('child-leaf').hasAttribute('disabled')).toBe(false);
    expect(currentLevel().classList.contains('enter-forward')).toBe(true);
    expect(root.querySelectorAll('.drilldown-level.current')).toHaveLength(1);

    await click(backButton());
    expect(root.querySelector('.drilldown-level.leaving').classList.contains('leave-back')).toBe(true);
    expect(root.querySelector('.drilldown-level.leaving .drilldown-back').hasAttribute('disabled')).toBe(true);
    expect(currentLevel().classList.contains('enter-back')).toBe(true);
  });

  it('removes the level that slid out once its animation ends', async () => {
    await click(row('group'));
    const leaving = root.querySelector('.drilldown-level.leaving') as HTMLElement;
    animationEnd(leaving, 'drilldown-leave-to-left');
    render();
    expect(root.querySelector('.drilldown-level.leaving')).toBeNull();
    expect(labels()).toEqual(['Disabled child', 'Child leaf', 'Inner']);
  });

  it('ignores the animationend of an earlier leaving level and of other animations', async () => {
    await click(row('group'));
    const previousLeaving = root.querySelector('.drilldown-level.leaving') as HTMLElement;

    // A second navigation; the previous leaving level ends its slide before the next render.
    row('inner').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    animationEnd(previousLeaving, 'drilldown-leave-to-left');
    animationEnd(currentLevel(), 'drilldown-enter-from-right');
    render();

    const leaving = root.querySelector('.drilldown-level.leaving') as HTMLElement;
    expect(leaving).not.toBeNull();
    expect(leaving.getAttribute('data-key')).toBe('group');
    expect(leaving.classList.contains('leave-forward')).toBe(true);
    expect(currentLevel().classList.contains('enter-forward')).toBe(true);

    // The wrong direction's keyframes do not end it either.
    animationEnd(leaving, 'drilldown-leave-to-right');
    render();
    expect(root.querySelector('.drilldown-level.leaving')).not.toBeNull();
  });

  it('gives the sliding-in level its final height until the slide ends', async () => {
    await click(row('group'));
    expect(currentLevel().style.height).not.toBe('');
    animationEnd(root.querySelector('.drilldown-level.leaving') as HTMLElement, 'drilldown-leave-to-left');
    render();
    expect(currentLevel().style.height).toBe('');
  });

  it('restores the scroll position of the level it goes back to while the slide runs', async () => {
    currentLevel().scrollTop = 120;
    await click(row('group'));
    await click(backButton());
    expect(root.querySelector('.drilldown-level.leaving')).not.toBeNull();
    expect(currentLevel().scrollTop).toBe(120);
  });

  it('lets a level that was still sliding in leave from where it is', async () => {
    await click(row('group'));
    const computed = jest
      .spyOn(window, 'getComputedStyle')
      .mockReturnValue({ transform: 'matrix(1, 0, 0, 1, 50, 0)', opacity: '0.4' } as CSSStyleDeclaration);
    await click(backButton());
    computed.mockRestore();

    const leaving = root.querySelector('.drilldown-level.leaving') as HTMLElement;
    expect(leaving.getAttribute('data-key')).toBe('group');
    expect(leaving.style.getPropertyValue('--drilldown-leave-from-transform')).toBe('matrix(1, 0, 0, 1, 50, 0)');
    expect(leaving.style.getPropertyValue('--drilldown-leave-from-opacity')).toBe('0.4');
  });

  it('starts a slide from a level at rest without a start position', async () => {
    await click(row('group'));
    const leaving = root.querySelector('.drilldown-level.leaving') as HTMLElement;
    expect(leaving.style.getPropertyValue('--drilldown-leave-from-transform')).toBe('');
  });

  it('switches levels without animation for reduced motion', async () => {
    const matchMedia = jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    await click(row('group'));
    expect(root.querySelector('.drilldown-level.leaving')).toBeNull();
    expect(currentLevel().classList.contains('enter-forward')).toBe(false);
    expect(labels()).toEqual(['Disabled child', 'Child leaf', 'Inner']);
    matchMedia.mockRestore();
  });

  it('emits a nested leaf with its immediate parent, at any depth', async () => {
    await click(row('group'));
    await click(row('child-leaf'));
    expect(selected).toHaveBeenLastCalledWith({ item: childLeaf, parent: group });

    await click(row('inner'));
    expect(labels()).toEqual(['Deep leaf']);
    expect(backButton().textContent).toContain('Inner');
    await click(row('deep-leaf'));
    expect(selected).toHaveBeenLastCalledWith({ item: deepLeaf, parent: inner });
  });

  it('goes back one level at a time', async () => {
    await click(row('group'));
    await click(row('inner'));
    await click(backButton());
    expect(labels()).toEqual(['Disabled child', 'Child leaf', 'Inner']);
    await click(backButton());
    expect(labels()).toEqual(['Leaf A', 'Group', 'Disabled']);
    expect(backButton()).toBeNull();
  });

  it('does not drill into a disabled parent', async () => {
    setItems([{ id: 'locked', label: 'Locked', isDisabled: true, children: [leafA] }]);
    await click(row('locked'));
    expect(labels()).toEqual(['Locked']);
  });

  it('returns to the root level when the items change', async () => {
    await click(row('group'));
    setItems([...items]);
    expect(labels()).toEqual(['Leaf A', 'Group', 'Disabled']);
    expect(backButton()).toBeNull();
  });

  it('returns to the root level on reset()', async () => {
    await click(row('group'));
    await component.reset();
    render();
    expect(labels()).toEqual(['Leaf A', 'Group', 'Disabled']);
  });

  describe('keyboard', () => {
    it('moves focus with ArrowDown and ArrowUp, skipping disabled items and wrapping', async () => {
      const focused = spyOnFocus();
      await key(row('a'), 'ArrowDown');
      expect(focused.pop()).toBe(id(row('group')));
      await key(row('group'), 'ArrowDown');
      expect(focused.pop()).toBe(id(row('a')));
      await key(row('a'), 'ArrowUp');
      expect(focused.pop()).toBe(id(row('group')));
    });

    it('moves focus to the first and last items with Home and End', async () => {
      const focused = spyOnFocus();
      await key(row('a'), 'End');
      expect(focused.pop()).toBe(id(row('group')));
      await key(row('group'), 'Home');
      expect(focused.pop()).toBe(id(row('a')));
    });

    it('keeps handled keys from reaching the page', async () => {
      const onWindowKey = jest.fn();
      window.addEventListener('keydown', onWindowKey);
      const event = await key(row('a'), 'ArrowDown');
      expect(event.defaultPrevented).toBe(true);
      expect(onWindowKey).not.toHaveBeenCalled();

      // Escape, Enter and Tab are left to the portal and the buttons.
      await key(row('a'), 'Escape');
      expect(onWindowKey).toHaveBeenCalledTimes(1);
      window.removeEventListener('keydown', onWindowKey);
    });

    it('drills in with ArrowRight and focuses the first enabled child', async () => {
      const focused = spyOnFocus();
      await key(row('group'), 'ArrowRight');
      expect(labels()).toEqual(['Disabled child', 'Child leaf', 'Inner']);
      expect(focused[focused.length - 1]).toBe(id(row('child-leaf')));
    });

    it('goes back with ArrowLeft and Backspace and focuses the parent row', async () => {
      await click(row('group'));
      await click(row('inner'));

      const focused = spyOnFocus();
      await key(row('deep-leaf'), 'ArrowLeft');
      expect(labels()).toEqual(['Disabled child', 'Child leaf', 'Inner']);
      expect(focused[focused.length - 1]).toBe(id(row('inner')));

      await key(row('child-leaf'), 'Backspace');
      expect(labels()).toEqual(['Leaf A', 'Group', 'Disabled']);
      expect(focused[focused.length - 1]).toBe(id(row('group')));
    });

    it('reaches the back button with ArrowUp from the first child', async () => {
      await click(row('group'));
      const focused = spyOnFocus();
      await key(row('child-leaf'), 'ArrowUp');
      expect(focused.pop()).toBe(id(backButton()));
    });

    it('ignores ArrowRight on a leaf and ArrowLeft on the root level', async () => {
      await key(row('a'), 'ArrowRight');
      await key(row('a'), 'ArrowLeft');
      expect(labels()).toEqual(['Leaf A', 'Group', 'Disabled']);
      expect(selected).not.toHaveBeenCalled();
    });
  });

  describe('with virtualFocus', () => {
    const board: IUpmadeMenuItem = { id: 'board', label: 'Board agent' };
    const off: IUpmadeMenuItem = { id: 'off', label: 'Off', isDisabled: true };
    const pink: IUpmadeMenuItem = { id: 'pink', label: 'Pink' };
    const green: IUpmadeMenuItem = { id: 'green', label: 'Green' };
    const newAgent: IUpmadeMenuItem = { id: 'new', label: 'New Agent', children: [pink, green] };

    /**
     * Forwards a key the way an input that keeps focus does, dispatched on the menu's element. The test DOM has no host
     * element, so this calls the host's `keydown` listener (checked below) directly.
     */
    const forward = (keyName: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key: keyName, cancelable: true, ...init });
      (component as any).handleVirtualKeyDown(event);
      render();
      return event;
    };
    const highlighted = () => currentLevel().querySelector('.drilldown-item.active')?.getAttribute('data-testid') ?? null;
    const announced = () => root.querySelector('.drilldown-live')?.textContent ?? null;

    beforeEach(() => {
      component.virtualFocus = true;
      setItems([board, off, newAgent]);
    });

    it('listens on its element for the keys the input forwards', () => {
      expect((component.render() as any).props.onKeyDown).toBe((component as any).handleVirtualKeyDown);
    });

    it('never takes the focus: its rows are out of the tab order and pressing one keeps the focus where it is', () => {
      const focused = spyOnFocus();
      expect(rows().map(el => el.getAttribute('tabindex'))).toEqual(['-1', '-1', '-1']);
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      row('board').dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);

      forward('ArrowDown');
      forward('Enter');
      expect(focused).toEqual([]);
      expect(backButton().getAttribute('tabindex')).toBe('-1');
    });

    it('moves the highlight with the forwarded arrow keys past disabled items, and marks only the keys it used', () => {
      expect(highlighted()).toBe('menu-item-board');
      expect(announced()).toBe('Board agent');

      expect(forward('ArrowDown').defaultPrevented).toBe(true);
      expect(highlighted()).toBe('menu-item-new');
      expect(announced()).toBe('New Agent');
      forward('ArrowDown');
      expect(highlighted()).toBe('menu-item-board');
      forward('ArrowUp');
      expect(highlighted()).toBe('menu-item-new');

      // Keys it has no use for stay with the input, e.g. to move the caret.
      expect(forward('ArrowLeft').defaultPrevented).toBe(false);
      expect(forward('Home').defaultPrevented).toBe(false);
      expect(forward('Escape').defaultPrevented).toBe(false);
    });

    it('opens children with ArrowRight or Enter, goes back with ArrowLeft, and picks with Enter or Tab', () => {
      expect(forward('ArrowRight').defaultPrevented).toBe(false);
      forward('ArrowDown');
      forward('Enter');
      expect(labels()).toEqual(['Pink', 'Green']);
      expect(highlighted()).toBe('menu-item-pink');
      expect(selected).not.toHaveBeenCalled();

      forward('ArrowDown');
      expect(forward('Tab', { shiftKey: true }).defaultPrevented).toBe(false);
      forward('Tab');
      expect(selected).toHaveBeenCalledWith({ item: green, parent: newAgent });

      forward('ArrowLeft');
      expect(labels()).toEqual(['Board agent', 'Off', 'New Agent']);
      expect(highlighted()).toBe('menu-item-new');
      forward('ArrowRight');
      expect(labels()).toEqual(['Pink', 'Green']);
    });

    it('reaches the back row of a nested level with the arrow keys, and goes back with Enter or Tab on it', () => {
      const isBackHighlighted = () => backButton().classList.contains('active');
      forward('ArrowDown');
      forward('Enter');
      expect(highlighted()).toBe('menu-item-pink');

      forward('ArrowUp');
      expect(isBackHighlighted()).toBe(true);
      expect(highlighted()).toBeNull();
      expect(announced()).toBe('Zurück, New Agent');
      // From the back row, ↑ wraps to the last item and ↓ comes back to it.
      forward('ArrowUp');
      expect(highlighted()).toBe('menu-item-green');
      forward('ArrowDown');
      expect(isBackHighlighted()).toBe(true);
      expect(forward('ArrowRight').defaultPrevented).toBe(false);

      expect(forward('Enter').defaultPrevented).toBe(true);
      expect(labels()).toEqual(['Board agent', 'Off', 'New Agent']);
      expect(highlighted()).toBe('menu-item-new');
      expect(selected).not.toHaveBeenCalled();

      forward('ArrowRight');
      forward('ArrowUp');
      expect(forward('Tab', { shiftKey: true }).defaultPrevented).toBe(false);
      forward('Tab');
      expect(labels()).toEqual(['Board agent', 'Off', 'New Agent']);
      expect(selected).not.toHaveBeenCalled();
    });

    it('keeps the back row highlighted when the items change, and highlights it under the pointer', () => {
      forward('ArrowDown');
      forward('Enter');
      backButton().dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
      render();
      expect(backButton().classList.contains('active')).toBe(true);

      const before = component.items;
      component.items = [board, { ...newAgent, children: [green] }];
      component.onItemsChange(component.items, before);
      render();
      expect(labels()).toEqual(['Green']);
      expect(backButton().classList.contains('active')).toBe(true);
    });

    it('highlights the row under the pointer', () => {
      row('new').dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
      render();
      expect(highlighted()).toBe('menu-item-new');
      // Not a disabled one.
      row('off').dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
      render();
      expect(highlighted()).toBe('menu-item-new');
    });

    it('keeps the shown level and the highlighted item when the items change, and goes up once its parent is gone', () => {
      forward('ArrowDown');
      forward('Enter');
      forward('ArrowDown');
      expect(highlighted()).toBe('menu-item-green');

      const before = component.items;
      component.items = [board, { ...newAgent, children: [green, pink] }];
      component.onItemsChange(component.items, before);
      render();
      expect(labels()).toEqual(['Green', 'Pink']);
      expect(highlighted()).toBe('menu-item-green');

      const withNew = component.items;
      component.items = [board];
      component.onItemsChange(component.items, withNew);
      render();
      expect(labels()).toEqual(['Board agent']);
      expect(backButton()).toBeNull();
      expect(highlighted()).toBe('menu-item-board');
    });

    it('highlights the first item again when highlightKey changes, e.g. for a new filter', () => {
      forward('ArrowDown');
      component.highlightKey = 'gr';
      component.onHighlightKeyChange();
      render();
      expect(highlighted()).toBe('menu-item-board');
    });

    it('scrolls only the shown level to bring the highlighted row into view', () => {
      const level = currentLevel();
      level.getBoundingClientRect = () => ({ top: 0, bottom: 100 }) as DOMRect;
      Object.defineProperty(level, 'scrollTop', { value: 0, writable: true });
      const active = level.querySelector('.drilldown-item.active') as HTMLElement;
      active.getBoundingClientRect = () => ({ top: 120, bottom: 160 }) as DOMRect;

      (component as any).currentLevelRef = level;
      (component as any).revealHighlight();

      expect(level.scrollTop).toBe(60);
    });
  });
});
