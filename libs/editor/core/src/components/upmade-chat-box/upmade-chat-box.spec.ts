jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  Watch: () => () => {},
  Event: () => () => {},
  Listen: () => () => {},
  Method: () => () => {},
  Element: () => () => {},
  Host: (props: any, children: any[]) => ({ type: 'Host', props, children }),
  h: (tag: any, props: any, ...children: any[]) => ({ type: tag, props, children }),
}));

import { UpmadeChatBox } from './upmade-chat-box';
import { UPMADE_CHAT_BOX_MENU_MENTION_ITEM } from '@upmade/core';

function findNode(node: any, predicate: (value: any) => boolean): any {
  if (!node || typeof node !== 'object') {
    return null;
  }

  if (predicate(node)) {
    return node;
  }

  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findNode(child, predicate);
      if (match) {
        return match;
      }
    }
    return null;
  }

  const children = Array.isArray(node.children) ? node.children : [node.children];
  for (const child of children) {
    const match = findNode(child, predicate);
    if (match) {
      return match;
    }
  }

  return null;
}

describe('upmade-chat-box', () => {
  it('keeps the stop button enabled while loading, even with no draft text', () => {
    const component = new UpmadeChatBox();
    component.loading = true;
    const emitStop = jest.fn();
    Object.defineProperty(component, 'chatStop', { value: { emit: emitStop } });

    const button = findNode(component.render(), node => node?.props?.class === 'chat-submit');

    expect(button.props.disabled).toBe(false);
    expect(button.props['aria-label']).toBe('Stop');
    button.props.onClick();

    expect(emitStop).toHaveBeenCalledTimes(1);
    expect(component.value).toBe('');
  });

  it('still respects the disabled state while loading', () => {
    const component = new UpmadeChatBox();
    component.loading = true;
    component.disabled = true;

    const button = findNode(component.render(), node => node?.props?.class === 'chat-submit');

    expect(button.props.disabled).toBe(true);
  });

  it('submits text when not loading', () => {
    const component = new UpmadeChatBox();
    component.loading = false;
    component.value = 'Draw a tree';
    const emitSubmit = jest.fn();
    Object.defineProperty(component, 'chatSubmit', { value: { emit: emitSubmit } });

    const button = findNode(component.render(), node => node?.props?.class === 'chat-submit');

    expect(button.props.disabled).toBe(false);
    button.props.onClick();

    expect(emitSubmit).toHaveBeenCalledWith('Draw a tree');
    expect(component.value).toBe('');
  });

  it('keeps the draft when Enter is pressed while loading', () => {
    const component = new UpmadeChatBox();
    component.loading = true;
    component.value = 'Next idea';
    const emitSubmit = jest.fn();
    Object.defineProperty(component, 'chatSubmit', { value: { emit: emitSubmit } });
    (component as any).scheduleCaretUpdate = jest.fn();
    const event = { key: 'Enter', shiftKey: false, isComposing: false, preventDefault: jest.fn(), stopPropagation: jest.fn() };

    (component as any).handleKeyDown(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(emitSubmit).not.toHaveBeenCalled();
    expect(component.value).toBe('Next idea');

    component.loading = false;
    (component as any).handleKeyDown(event);
    expect(emitSubmit).toHaveBeenCalledWith('Next idea');
    expect(component.value).toBe('');
  });

  describe('chips', () => {
    const byClass = (className: string) => (node: any) => node?.props?.class === className;
    const byKey = (key: string) => (node: any) => node?.props?.key === key;
    const pageChip = { id: 'page', label: 'Music player', detail: 'play-button', icon: 'cursor' };
    const tipChip = { id: 'tip', label: 'Weather', hint: 'Pick an element' };

    it('renders an empty, polite chip row before the card', () => {
      const tree = new UpmadeChatBox().render();

      expect(tree.children[0].props.class).toBe('chat-chips');
      expect(tree.children[0].props['aria-live']).toBe('polite');
      expect(tree.children[1].props.class).toBe('chat-box');
      expect(findNode(tree.children[0], byClass('chat-chip'))).toBeNull();
    });

    it('colours the icon of a chip with a colour', () => {
      const component = new UpmadeChatBox();
      component.chips = [{ id: 'agent', label: 'Pink', icon: 'bot', color: '#FF6AB5', agentId: 'pink' }];
      const chip = findNode(component.render(), byKey('agent'));

      expect(chip.props.class).toBe('chat-chip');
      expect(findNode(chip, byClass('chat-chip-icon')).props.style).toEqual({ color: '#FF6AB5', '--upmade-icon-color': '#FF6AB5' });
      expect(findNode(chip, byClass('chat-chip-label')).children).toEqual(['Pink']);
    });

    it('renders chips set after creation', () => {
      const component = new UpmadeChatBox();
      component.chips = [pageChip, tipChip];
      const tree = component.render();

      const page = findNode(tree, byKey('page'));
      expect(page.props.class).toBe('chat-chip');
      expect(page.props.role).toBe('group');
      expect(page.props['aria-label']).toBe('Music player, play-button');
      expect(findNode(page, byClass('chat-chip-icon')).props.name).toBe('cursor');
      expect(findNode(page, byClass('chat-chip-label')).children).toEqual(['Music player']);
      expect(findNode(page, byClass('chat-chip-separator')).props['aria-hidden']).toBe('true');
      expect(findNode(page, byClass('chat-chip-detail')).children).toEqual(['play-button']);
      expect(findNode(page, byClass('chat-chip-hint'))).toBeNull();

      const tip = findNode(tree, byKey('tip'));
      expect(tip.props['aria-label']).toBe('Weather');
      expect(findNode(tip, byClass('chat-chip-hint')).children).toEqual(['Pick an element']);
      expect(findNode(tip, byClass('chat-chip-separator'))).toBeNull();
      expect(findNode(tip, byClass('chat-chip-detail'))).toBeNull();
      expect(findNode(tip, byClass('chat-chip-icon'))).toBeNull();
      expect(findNode(page, byClass('chat-chip-icon')).props.style).toBeUndefined();

      component.chips = [];
      expect(findNode(component.render(), byClass('chat-chip'))).toBeNull();
      component.chips = null as any;
      expect(findNode(component.render(), byClass('chat-chip'))).toBeNull();
    });

    it('emits chatChipRemove with the chip from the remove button', () => {
      const component = new UpmadeChatBox();
      const chips = [pageChip];
      component.chips = chips;
      const emit = jest.fn();
      Object.defineProperty(component, 'chatChipRemove', { value: { emit } });

      const button = findNode(component.render(), byClass('chat-chip-remove'));

      expect(button.type).toBe('button');
      expect(button.props.type).toBe('button');
      expect(button.props['aria-label']).toBe('Remove');
      expect(button.props.title).toBe('Remove');
      expect(button.props.disabled).toBe(false);
      button.props.onClick({ currentTarget: {} });

      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit.mock.calls[0][0]).toBe(pageChip);
      expect(component.chips).toBe(chips);
      expect(component.chips).toEqual([pageChip]);
    });

    it('moves focus to the input only after keyboard activation', () => {
      const component = new UpmadeChatBox();
      component.chips = [pageChip];
      const emit = jest.fn();
      Object.defineProperty(component, 'chatChipRemove', { value: { emit } });
      const focusedButton = {};
      const focus = jest.fn();
      (component as any).host = { shadowRoot: { activeElement: focusedButton } };
      (component as any).textareaRef = { focus };

      const button = findNode(component.render(), byClass('chat-chip-remove'));
      button.props.onClick({ currentTarget: focusedButton });
      expect(focus).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledTimes(1);

      button.props.onClick({ currentTarget: {} });
      expect(focus).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledTimes(2);
    });

    it('keeps focus in the input when a chip is pressed', () => {
      const component = new UpmadeChatBox();
      component.chips = [pageChip];
      const preventDefault = jest.fn();

      findNode(component.render(), byClass('chat-chip')).props.onMouseDown({ preventDefault });

      expect(preventDefault).toHaveBeenCalledTimes(1);
    });

    it('localizes the remove label, including late terms updates', () => {
      const component = new UpmadeChatBox();
      component.chips = [pageChip];
      expect(findNode(component.render(), byClass('chat-chip-remove')).props['aria-label']).toBe('Remove');

      component.terms = { 'chatBox.removeChip': 'Entfernen' };
      const button = findNode(component.render(), byClass('chat-chip-remove'));

      expect(button.props['aria-label']).toBe('Entfernen');
      expect(button.props.title).toBe('Entfernen');
    });

    it('shows at most three chips and summarizes the rest', () => {
      const component = new UpmadeChatBox();
      component.chips = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, label: id }));
      const findAll = (node: any, out: any[] = []): any[] => {
        if (!node || typeof node !== 'object') return out;
        if (Array.isArray(node)) { node.forEach(child => findAll(child, out)); return out; }
        if (node.props?.class === 'chat-chip') out.push(node);
        findAll(node.children, out);
        return out;
      };

      let tree = component.render();
      expect(findAll(tree).map(chip => chip.props.key)).toEqual(['a', 'b', 'c']);
      expect(findNode(tree, byClass('chat-chips-more')).children.join('')).toBe('+2 more');

      component.terms = { 'chatBox.moreChips': 'weitere' };
      expect(findNode(component.render(), byClass('chat-chips-more')).children.join('')).toBe('+2 weitere');

      component.chips = component.chips.slice(0, 3);
      tree = component.render();
      expect(findAll(tree)).toHaveLength(3);
      expect(findNode(tree, byClass('chat-chips-more'))).toBeNull();
    });

    it('disables remove buttons only while the chat box is disabled', () => {
      const component = new UpmadeChatBox();
      component.chips = [pageChip];
      component.disabled = true;
      expect(findNode(component.render(), byClass('chat-chip-remove')).props.disabled).toBe(true);

      component.disabled = false;
      component.loading = true;
      expect(findNode(component.render(), byClass('chat-chip-remove')).props.disabled).toBe(false);
    });
  });

  describe('"+" menu', () => {
    const menuButton = (component: UpmadeChatBox) =>
      findNode(component.render(), node => typeof node?.props?.class === 'object' && node.props.class['chat-menu-button']);
    const menu = (component: UpmadeChatBox) => findNode(component.render(), node => node?.type === 'upmade-drilldown-menu');
    const open = async (component: UpmadeChatBox) => {
      const button = menuButton(component);
      button.props.ref({} as HTMLButtonElement);
      await button.props.onClick({ stopPropagation: jest.fn() });
    };
    const select = (component: UpmadeChatBox, item: any, parent: any = null) =>
      menu(component).props.onItemSelect({ stopPropagation: jest.fn(), detail: { item, parent } });

    it('shows no "+" without items', () => {
      const component = new UpmadeChatBox();
      expect(menuButton(component)).toBeNull();
    });

    it('opens a drilldown menu of the visible items, with translated labels at every level', async () => {
      const component = new UpmadeChatBox();
      component.terms = { 'chatBox.menu': 'Add', 'chatBox.menu.image': 'Add image', 'chatBox.menu.agent': 'Add agent', 'chatBox.menu.back': 'Zurück' } as UpmadeChatBox['terms'];
      component.menuItems = [
        { id: 'image', label: 'chatBox.menu.image', icon: 'image', children: [{ id: 'nested', label: 'chatBox.menu.agent' }, { id: 'gone', label: 'Gone', isVisible: false }] },
        { id: 'hidden', label: 'Hidden', isVisible: async () => false },
        { id: 'plain', label: 'Plain' },
      ];
      const button = menuButton(component);
      expect(button.props['aria-label']).toBe('Add');
      expect(button.props['aria-expanded']).toBe('false');

      const anchor = {} as HTMLButtonElement;
      button.props.ref(anchor);
      await button.props.onClick({ stopPropagation: jest.fn() });

      expect(component.menuAnchor).toBe(anchor);
      expect(menu(component).props.items).toEqual([
        { id: 'image', label: 'Add image', icon: 'image', children: [{ id: 'nested', label: 'Add agent', children: undefined }] },
        { id: 'plain', label: 'Plain', children: undefined },
      ]);
      expect(menu(component).props.backLabel).toBe('Zurück');
      expect(menuButton(component).props['aria-expanded']).toBe('true');
    });

    it('never changes the configured items', async () => {
      const component = new UpmadeChatBox();
      component.terms = { 'chatBox.menu.image': 'Add image' };
      const child = { id: 'child', label: 'chatBox.menu.image' };
      const parent = { id: 'parent', label: 'chatBox.menu.image', children: [child] };
      component.menuItems = [parent];
      await open(component);

      const [shownParent] = component.visibleMenuItems;
      expect(shownParent).not.toBe(parent);
      expect(shownParent.children[0]).not.toBe(child);
      expect(parent).toEqual({ id: 'parent', label: 'chatBox.menu.image', children: [child] });
      expect(child).toEqual({ id: 'child', label: 'chatBox.menu.image' });
    });

    it('hides items whose visibility check fails, and parents whose children are all hidden', async () => {
      const component = new UpmadeChatBox();
      component.menuItems = [
        {
          id: 'throws',
          label: 'Throws',
          isVisible: () => {
            throw new Error('nope');
          },
        },
        { id: 'empty', label: 'Empty', children: [{ id: 'a', label: 'A', isVisible: () => false }, { id: 'b', label: 'B', isVisible: async () => Promise.reject(new Error('nope')) }] },
        { id: 'deep', label: 'Deep', children: [{ id: 'level', label: 'Level', children: [{ id: 'leaf', label: 'Leaf', isVisible: async () => true }] }] },
      ];
      await open(component);

      expect(component.visibleMenuItems.map(item => item.id)).toEqual(['deep']);
      expect(component.visibleMenuItems[0].children[0].children[0].id).toBe('leaf');
    });

    it('does not open when no item is visible', async () => {
      const component = new UpmadeChatBox();
      component.menuItems = [{ id: 'hidden', label: 'Hidden', isVisible: false }];
      await open(component);
      expect(component.menuAnchor).toBeNull();
    });

    it('runs the picked item, emits menuItemSelect with the configured item, and closes', async () => {
      const component = new UpmadeChatBox();
      const action = jest.fn();
      const item = { id: 'image', label: 'chatBox.menu.image', action };
      component.menuItems = [item];
      const emit = jest.fn();
      Object.defineProperty(component, 'menuItemSelect', { value: { emit } });
      await open(component);

      select(component, component.visibleMenuItems[0]);

      expect(action).toHaveBeenCalledWith(item, null);
      expect(emit).toHaveBeenCalledWith({ item, parent: null });
      expect(component.menuAnchor).toBeNull();
    });

    it('maps a nested pick to the configured item and its configured parent, even with repeated ids', async () => {
      const component = new UpmadeChatBox();
      const firstAction = jest.fn();
      const secondAction = jest.fn();
      const first = { id: 'same', label: 'First', action: firstAction };
      const second = { id: 'same', label: 'Second', action: secondAction };
      const groupA = { id: 'group', label: 'Group A', children: [first] };
      const groupB = { id: 'group', label: 'Group B', children: [{ id: 'inner', label: 'Inner', children: [second] }] };
      component.menuItems = [groupA, groupB];
      const emit = jest.fn();
      Object.defineProperty(component, 'menuItemSelect', { value: { emit } });
      await open(component);

      const shownInner = component.visibleMenuItems[1].children[0];
      select(component, shownInner.children[0], shownInner);

      expect(firstAction).not.toHaveBeenCalled();
      expect(secondAction).toHaveBeenCalledWith(second, groupB.children[0]);
      expect(emit).toHaveBeenCalledWith({ item: second, parent: groupB.children[0] });
      expect(component.menuAnchor).toBeNull();
    });

    it('gives the drilldown menu new items on every opening, so it starts at the root level', async () => {
      const component = new UpmadeChatBox();
      component.menuItems = [{ id: 'group', label: 'Group', children: [{ id: 'leaf', label: 'Leaf' }] }];
      await open(component);
      const firstItems = menu(component).props.items;

      await open(component); // closes
      expect(component.menuAnchor).toBeNull();
      await open(component);
      expect(menu(component).props.items).not.toBe(firstItems);
    });
  });

  describe('"@" mentions', () => {
    const items = [
      { id: 'timer', label: 'Pomodoro Timer', icon: 'layoutTemplate', keywords: ['Embed'] },
      { id: 'tim', label: 'Tim', icon: 'type', keywords: ['Text'] },
      { id: 'shape', label: 'Shape', icon: 'shapes', keywords: ['Shape'] },
    ];
    let originalExecCommand: unknown;

    beforeEach(() => {
      // The test document has no editing commands: the box falls back to setRangeText.
      originalExecCommand = (document as any).execCommand;
      (document as any).execCommand = jest.fn(() => false);
    });

    afterEach(() => {
      (document as any).execCommand = originalExecCommand;
    });

    /** A chat box with a stand-in textarea that keeps a value and a selection, as a focused one does. */
    function setup() {
      const component = new UpmadeChatBox();
      const textarea: any = {
        value: '',
        selectionStart: 0,
        selectionEnd: 0,
        setSelectionRange(start: number, end: number) {
          this.selectionStart = start;
          this.selectionEnd = end;
        },
        setRangeText(text: string, start: number, end: number) {
          this.value = this.value.slice(0, start) + text + this.value.slice(end);
          this.selectionStart = this.selectionEnd = start + text.length;
        },
        dispatchEvent: jest.fn(() => {
          (component as any).handleInput({ target: textarea });
          return true;
        }),
        focus: jest.fn(),
        blur: jest.fn(),
      };
      (component as any).textareaRef = textarea;
      (component as any).host = { shadowRoot: { activeElement: textarea } };
      (component as any).scheduleCaretUpdate = jest.fn();
      (component as any).expandIfOverflowing = jest.fn();
      component.mentionsEnabled = true;
      component.mentionItems = items as any;
      component.isFocused = true;
      const mentions = jest.fn();
      const queries = jest.fn();
      Object.defineProperty(component, 'mentionsChange', { value: { emit: mentions } });
      Object.defineProperty(component, 'mentionQueryChange', { value: { emit: queries } });
      Object.defineProperty(component, 'chatSubmit', { value: { emit: jest.fn() } });

      const type = (text: string) => {
        textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd);
        (component as any).handleInput({ target: textarea });
      };
      const press = (key: string, extra: Record<string, unknown> = {}) => {
        const event = { key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, isComposing: false, preventDefault: jest.fn(), stopPropagation: jest.fn(), ...extra };
        (component as any).handleKeyDown(event);
        return event;
      };
      const options = () => {
        const list = findNode(component.render(), node => node?.props?.role === 'listbox');
        return list ? list.children.flat().map((option: any) => [findNode(option, node => node?.props?.class === 'chat-mention-label').children[0], option.props.class.active]) : [];
      };
      const input = () => findNode(component.render(), node => node?.type === 'textarea');
      return { component, textarea, mentions, queries, type, press, options, input };
    }

    it('opens a menu of the matching items after @ and reports the query', () => {
      const { type, queries, options, input } = setup();
      type('make @');
      expect(queries).toHaveBeenLastCalledWith('');
      expect(options()).toEqual([
        ['Pomodoro Timer', true],
        ['Tim', false],
        ['Shape', false],
      ]);
      expect(input().props['aria-expanded']).toBe('true');
      expect(input().props['aria-activedescendant']).toBe('chat-mention-option-0');

      type('ti');
      expect(queries).toHaveBeenLastCalledWith('ti');
      expect(options()).toEqual([
        ['Tim', true],
        ['Pomodoro Timer', false],
      ]);
    });

    it('moves the highlight with the arrow keys and picks with Enter, replacing the query with @label', () => {
      const { component, textarea, type, press, mentions, queries, options } = setup();
      type('make @ti');
      press('ArrowDown');
      expect(options()[1]).toEqual(['Pomodoro Timer', true]);
      press('ArrowDown');
      expect(options()[0]).toEqual(['Tim', true]);
      press('ArrowUp');

      const enter = press('Enter');

      expect(enter.preventDefault).toHaveBeenCalled();
      expect(textarea.value).toBe('make @Pomodoro Timer ');
      expect(component.value).toBe('make @Pomodoro Timer ');
      expect(mentions).toHaveBeenLastCalledWith([{ id: 'timer', label: 'Pomodoro Timer', start: 5, end: 20 }]);
      expect(queries).toHaveBeenLastCalledWith(null);
      expect(options()).toEqual([]);
      expect((component as any).chatSubmit.emit).not.toHaveBeenCalled();
    });

    it('picks with Tab and a click, and leaves Shift+Enter to the text', () => {
      const { textarea, type, press, component } = setup();
      type('@sh');
      press('Tab');
      expect(textarea.value).toBe('@Shape ');

      type('and @');
      const shiftEnter = press('Enter', { shiftKey: true });
      expect(shiftEnter.preventDefault).not.toHaveBeenCalled();

      const option = findNode(component.render(), node => node?.props?.role === 'option');
      option.props.onClick();
      expect(textarea.value).toBe('@Shape and @Pomodoro Timer ');
    });

    it('keeps a space that follows the caret instead of adding one', () => {
      const { textarea, type, press } = setup();
      type('@t red');
      textarea.setSelectionRange(2, 2);
      (textarea as any).dispatchEvent();
      press('Enter');
      expect(textarea.value).toBe('@Tim red');
    });

    it('closes the menu with Escape without leaving the box, until another mention starts', () => {
      const { textarea, type, press, options } = setup();
      type('@ti');
      const escape = press('Escape');

      expect(escape.stopPropagation).toHaveBeenCalled();
      expect(textarea.blur).not.toHaveBeenCalled();
      expect(options()).toEqual([]);
      type('m');
      expect(options()).toEqual([]);

      type(' @');
      expect(options().length).toBe(3);
    });

    it('closes once nothing matches and stays closed without mentions', () => {
      const { component, type, options, queries } = setup();
      type('@zz');
      expect(options()).toEqual([]);

      component.mentionsEnabled = false;
      (component as any).onMentionsEnabledChange();
      expect(queries).toHaveBeenLastCalledWith(null);
      type(' @');
      expect(options()).toEqual([]);
    });

    it('turns an edited mention back into text, but keeps it when typing after it', () => {
      const { textarea, type, press, mentions } = setup();
      type('@sh');
      press('Enter');
      type('now');
      expect(mentions).toHaveBeenCalledTimes(1);

      textarea.setSelectionRange(3, 3);
      type('x');
      expect(textarea.value).toBe('@Shxape now');
      expect(mentions).toHaveBeenLastCalledWith([]);
    });

    it('deletes a whole mention with Backspace right after it', () => {
      const { textarea, type, press, mentions } = setup();
      type('hi @sh');
      press('Enter');
      textarea.setSelectionRange(9, 9);

      const backspace = press('Backspace');

      expect(backspace.preventDefault).toHaveBeenCalled();
      expect(textarea.value).toBe('hi  ');
      expect(mentions).toHaveBeenLastCalledWith([]);
    });

    it('removes mentions by id with a space next to them, or keeps their text', async () => {
      const { component, textarea, type, press, mentions } = setup();
      type('ask @sh');
      press('Enter');
      type('and @ti');
      press('Enter');
      expect(textarea.value).toBe('ask @Shape and @Tim ');

      await component.removeMentions(['shape']);
      expect(textarea.value).toBe('ask and @Tim ');
      expect(component.value).toBe('ask and @Tim ');
      expect(mentions).toHaveBeenLastCalledWith([{ id: 'tim', label: 'Tim', start: 8, end: 12 }]);

      await component.removeMentions(['tim'], { keepText: true });
      expect(textarea.value).toBe('ask and @Tim ');
      expect(mentions).toHaveBeenLastCalledWith([]);
    });

    it('keeps the mention right after a removed one, with the box focused or not, also with the same label', async () => {
      for (const focused of [true, false]) {
        const { component, textarea, type, press, mentions } = setup();
        component.mentionItems = [...items, { id: 'shape2', label: 'Shape', icon: 'shapes' }] as any;
        type('@sh');
        press('Enter');
        type('@ti');
        press('Enter');
        type('@sh');
        press('ArrowDown');
        press('Enter');
        expect(textarea.value).toBe('@Shape @Tim @Shape ');
        if (!focused) {
          (component as any).host = { shadowRoot: { activeElement: null } };
        }

        await component.removeMentions(['shape']);

        expect(textarea.value).toBe('@Tim @Shape ');
        expect(mentions).toHaveBeenLastCalledWith([
          { id: 'tim', label: 'Tim', start: 0, end: 4 },
          { id: 'shape2', label: 'Shape', start: 5, end: 11 },
        ]);
      }
    });

    it('brings a mention back when undo restores its text, and takes it away again on redo', () => {
      const { component, textarea, type, press, mentions } = setup();
      const history = (inputType: string, value: string) => {
        textarea.value = value;
        textarea.setSelectionRange(value.length, value.length);
        (component as any).handleInput({ target: textarea, inputType });
      };
      type('hi @sh');
      press('Enter');
      textarea.setSelectionRange(9, 9);
      press('Backspace');
      expect(mentions).toHaveBeenLastCalledWith([]);

      history('historyUndo', 'hi @Shape ');
      expect(mentions).toHaveBeenLastCalledWith([{ id: 'shape', label: 'Shape', start: 3, end: 9 }]);
      history('historyRedo', 'hi  ');
      expect(mentions).toHaveBeenLastCalledWith([]);

      // Undoing the pick goes back to the typed query; redoing it brings the mention back.
      history('historyUndo', 'hi @Shape ');
      history('historyUndo', 'hi @sh');
      expect(mentions).toHaveBeenLastCalledWith([]);
      history('historyRedo', 'hi @Shape ');
      expect(mentions).toHaveBeenLastCalledWith([{ id: 'shape', label: 'Shape', start: 3, end: 9 }]);
    });

    it('follows the order of undo and redo, so two objects with the same title are never mixed up', async () => {
      const { component, textarea, type, press, mentions } = setup();
      component.mentionItems = [...items, { id: 'shape2', label: 'Shape', icon: 'shapes' }] as any;
      const history = (inputType: string, value: string) => {
        textarea.value = value;
        textarea.setSelectionRange(value.length, value.length);
        (component as any).handleInput({ target: textarea, inputType });
        return mentions.mock.calls[mentions.mock.calls.length - 1][0].map((mention: any) => mention.id);
      };
      type('@sh');
      press('Enter');
      await component.removeMentions(['shape']);
      type('@sh');
      press('ArrowDown');
      press('Enter');
      expect(textarea.value).toBe('@Shape ');

      expect(history('historyUndo', '@sh')).toEqual([]);
      expect(history('historyUndo', '')).toEqual([]);
      expect(history('historyUndo', '@Shape ')).toEqual(['shape']);
      expect(history('historyRedo', '')).toEqual([]);
      expect(history('historyRedo', '@Shape ')).toEqual(['shape2']);

      // The same text typed again by hand, without a mention, does not hide the earlier mention from undo.
      textarea.setSelectionRange(6, 6);
      press('Backspace');
      expect(textarea.value).toBe(' ');
      textarea.setSelectionRange(0, 0);
      type('@Shape');
      expect(textarea.value).toBe('@Shape ');
      expect(history('historyUndo', ' ')).toEqual([]);
      expect(history('historyUndo', '@Shape ')).toEqual(['shape2']);
    });

    it('keeps redo for a picked mention after undo went back to the empty text the box started with', () => {
      const { component, textarea, type, press, mentions } = setup();
      const history = (inputType: string, value: string) => {
        textarea.value = value;
        textarea.setSelectionRange(value.length, value.length);
        (component as any).handleInput({ target: textarea, inputType });
        return mentions.mock.calls.length ? mentions.mock.calls[mentions.mock.calls.length - 1][0].map((mention: any) => mention.id) : [];
      };
      type('@sh');
      press('Enter');

      expect(history('historyUndo', '@sh')).toEqual([]);
      expect(history('historyUndo', '')).toEqual([]);
      expect(history('historyRedo', '@sh')).toEqual([]);
      expect(history('historyRedo', '@Shape ')).toEqual(['shape']);

      // A text from before the history, too: what redo can bring back stays.
      (component as any).mentionHistory = (component as any).mentionHistory.slice(-1);
      expect(history('historyUndo', '@sh')).toEqual([]);
      expect(history('historyRedo', '@Shape ')).toEqual(['shape']);
    });

    it('keeps redo for other mentions when a deleted object\'s mention turns into words meanwhile', async () => {
      const { component, textarea, type, press, mentions } = setup();
      const history = (inputType: string, value: string) => {
        textarea.value = value;
        textarea.setSelectionRange(value.length, value.length);
        (component as any).handleInput({ target: textarea, inputType });
        return mentions.mock.calls[mentions.mock.calls.length - 1][0].map((mention: any) => mention.id);
      };
      type('x @sh');
      press('Enter');
      type('@ti');
      press('Enter');
      history('historyUndo', 'x @Shape @ti');
      history('historyUndo', 'x @Shape ');

      await component.removeMentions(['shape'], { keepText: true });

      history('historyRedo', 'x @Shape @ti');
      expect(history('historyRedo', 'x @Shape @Tim ')).toEqual(['tim']);
    });

    it('removes mentions written right after one another in one edit', async () => {
      const { component, textarea, type, press, mentions } = setup();
      type('@sh');
      press('Enter');
      type('@ti');
      press('Enter');
      // Delete the space between them, then add text after them.
      textarea.setSelectionRange(6, 7);
      type('');
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      type(' x');
      expect(textarea.value).toBe('@Shape@Tim  x');
      const edits = textarea.dispatchEvent.mock.calls.length;

      await component.removeMentions(['shape', 'tim']);

      expect(textarea.value).toBe('x');
      expect(textarea.dispatchEvent.mock.calls.length).toBe(edits + 1);
      expect(mentions).toHaveBeenLastCalledWith([]);
    });

    it('never splits a character when it removes a mention followed by one with a similar title', async () => {
      const { component, textarea, type, press, mentions } = setup();
      component.mentionItems = [
        { id: 'notes', label: '\u{1F4DD} Notes' },
        { id: 'ideas', label: '\u{1F4A1} Ideas' },
      ] as any;
      type('@\u{1F4DD}');
      press('Enter');
      type('@\u{1F4A1}');
      press('Enter');
      expect(textarea.value).toBe('@\u{1F4DD} Notes @\u{1F4A1} Ideas ');
      const select = jest.spyOn(textarea, 'setSelectionRange');

      await component.removeMentions(['notes']);

      // From the removed mention's "@" to its space, not from inside the emoji both titles start with.
      expect(select.mock.calls[0]).toEqual([0, 10]);
      expect(textarea.value).toBe('@\u{1F4A1} Ideas ');
      expect(mentions).toHaveBeenLastCalledWith([{ id: 'ideas', label: '\u{1F4A1} Ideas', start: 0, end: 9 }]);
    });

    it('removes several mentions in one edit, so one undo brings them all back', async () => {
      const { component, textarea, type, press, mentions } = setup();
      type('@sh');
      press('Enter');
      type('@ti');
      press('Enter');
      type('@sh');
      press('Enter');
      const edits = textarea.dispatchEvent.mock.calls.length;
      const emitted = mentions.mock.calls.length;

      await component.removeMentions(['shape']);

      expect(textarea.value).toBe('@Tim ');
      expect(textarea.dispatchEvent.mock.calls.length).toBe(edits + 1);
      expect(mentions.mock.calls.slice(emitted)).toEqual([[[{ id: 'tim', label: 'Tim', start: 0, end: 4 }]]]);

      textarea.value = '@Shape @Tim @Shape ';
      (component as any).handleInput({ target: textarea, inputType: 'historyUndo' });
      expect(mentions.mock.calls[mentions.mock.calls.length - 1][0].map((mention: any) => mention.id)).toEqual(['shape', 'tim', 'shape']);
    });

    it('does not bring back the mention of a removed item with undo', async () => {
      const { component, textarea, type, press, mentions } = setup();
      type('@sh');
      press('Enter');
      textarea.setSelectionRange(6, 6);
      press('Backspace');
      await component.removeMentions(['shape'], { keepText: true });
      mentions.mockClear();

      textarea.value = '@Shape ';
      (component as any).handleInput({ target: textarea, inputType: 'historyUndo' });

      expect(mentions).not.toHaveBeenCalled();
    });

    it('leaves the Enter that confirms an input method composition alone, also as Safari sends it', () => {
      const { component, textarea, type, press } = setup();
      type('@ti');
      const confirm = press('Enter', { keyCode: 229 });
      expect(confirm.preventDefault).not.toHaveBeenCalled();
      expect(textarea.value).toBe('@ti');

      type('zz');
      press('Enter', { keyCode: 229 });
      press('Enter', { isComposing: true });
      expect((component as any).chatSubmit.emit).not.toHaveBeenCalled();
    });

    it('reports no query for the inserted text while picking, also through the value watcher', () => {
      const { component, type, press, queries } = setup();
      // Like Stencil, call the watcher whenever `value` changes.
      let value = '';
      Object.defineProperty(component, 'value', {
        configurable: true,
        get: () => value,
        set: (next: string) => {
          const changed = next !== value;
          value = next;
          if (changed) component.onValueChange(next);
        },
      });
      type('@sh');
      queries.mockClear();

      press('Enter');

      expect(queries.mock.calls).toEqual([[null]]);
    });

    it('keeps the highlight on its item when the items change while the menu is open', () => {
      const { component, type, press, options } = setup();
      type('@');
      (component as any).componentDidRender();
      press('ArrowDown');
      const previous = component.mentionItems;
      component.mentionItems = [{ id: 'new', label: 'New note' }, ...items] as any;

      component.onMentionItemsChange(component.mentionItems, previous);

      expect(options().find(([, active]) => active)).toEqual(['Tim', true]);
      // Once its item is gone, the highlight goes back to the first row.
      const withNew = component.mentionItems;
      component.mentionItems = items.filter(item => item.id !== 'tim') as any;
      component.onMentionItemsChange(component.mentionItems, withNew);
      expect(options()[0]).toEqual(['Pomodoro Timer', true]);
    });

    it('starts on the first row of the first items a new mention or query shows', () => {
      const { component, type, options } = setup();
      type('@');
      const previous = component.mentionItems;
      component.mentionItems = [items[2], items[0], items[1]] as any;

      component.onMentionItemsChange(component.mentionItems, previous);

      expect(options()[0]).toEqual(['Shape', true]);
    });

    it('keeps an untouched highlight on the item the menu showed when an object is added meanwhile', () => {
      const { component, type, press, textarea } = setup();
      type('@');
      (component as any).componentDidRender();
      const previous = component.mentionItems;
      component.mentionItems = [{ id: 'agent-note', label: 'Agent note' }, ...items] as any;

      component.onMentionItemsChange(component.mentionItems, previous);
      press('Enter');

      expect(textarea.value).toBe('@Pomodoro Timer ');
    });

    it('scrolls the list to the highlighted row when it moves, or when a re-rank pushes a visible one out of view', () => {
      const { component, type, press } = setup();
      type('@');
      let optionTop = 300;
      const option = { getBoundingClientRect: () => ({ top: optionTop, bottom: optionTop + 40 }) };
      const list: any = { isConnected: true, scrollTop: 0, querySelector: () => option, getBoundingClientRect: () => ({ top: 0, bottom: 200 }) };
      (component as any).mentionListRef = list;

      (component as any).revealActiveMention();
      expect(list.scrollTop).toBe(140);
      list.scrollTop = 0;
      (component as any).revealActiveMention();
      expect(list.scrollTop).toBe(0);

      // The same item on another row after a re-rank: the element is reused, the row is not.
      (component as any).componentDidRender();
      press('ArrowDown');
      optionTop = 100;
      const previous = component.mentionItems;
      component.mentionItems = [{ id: 'new', label: 'New' }, ...items] as any;
      component.onMentionItemsChange(component.mentionItems, previous);
      optionTop = 300;
      (component as any).revealActiveMention();
      expect(list.scrollTop).toBe(140);

      // A list scrolled away from the highlighted row stays put when the items change.
      list.scrollTop = 0;
      const withNew = component.mentionItems;
      component.mentionItems = [{ id: 'newer', label: 'Newer' }, ...withNew] as any;
      component.onMentionItemsChange(component.mentionItems, withNew);
      (component as any).revealActiveMention();
      expect(list.scrollTop).toBe(0);
    });

    it('follows the window and the visual viewport only while the menu is open', () => {
      const { type, press } = setup();
      const add = jest.spyOn(window, 'addEventListener');
      const remove = jest.spyOn(window, 'removeEventListener');
      try {
        type('@');
        expect(add).toHaveBeenCalledWith('resize', expect.any(Function));
        press('Escape');
        expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
      } finally {
        add.mockRestore();
        remove.mockRestore();
      }
    });

    it('lists at most 50 matches, which the arrow keys wrap around', () => {
      const { component, type, press, options } = setup();
      component.mentionItems = Array.from({ length: 120 }, (_, index) => ({ id: `n${index}`, label: `Note ${index}` }));
      type('@');
      expect(options()).toHaveLength(50);

      press('ArrowUp');
      expect(options()[49]).toEqual(['Note 49', true]);
    });

    it('starts a mention from the "+" menu where the caret was, or at the end of a collapsed box', () => {
      const { component, textarea, type, queries } = setup();
      type('make red');
      component.mode = 'expanded';
      textarea.setSelectionRange(4, 4);
      (component as any).startMention();
      expect(textarea.value).toBe('make @ red');
      expect(queries).toHaveBeenLastCalledWith('');

      component.mode = 'collapsed';
      textarea.setSelectionRange(0, 0);
      (component as any).startMention();
      expect(textarea.value).toBe('make @ red @');
    });

    it('forgets the mentions when the text is cleared, e.g. after sending', () => {
      const { component, textarea, type, press, mentions } = setup();
      type('@sh');
      press('Enter');
      component.value = '';
      textarea.value = '';
      component.onValueChange('');

      expect(mentions).toHaveBeenLastCalledWith([]);
    });

    it('offers "Mention object" in the "+" menu only with mentions, and starts a mention with it', async () => {
      const { component, textarea, type, queries } = setup();
      component.menuItems = [UPMADE_CHAT_BOX_MENU_MENTION_ITEM as any, { id: 'image', label: 'Image' }];
      Object.defineProperty(component, 'menuItemSelect', { value: { emit: jest.fn() } });
      component.mentionsEnabled = false;
      expect((await (component as any).resolveMenuItems()).map((item: any) => item.id)).toEqual(['image']);

      component.mentionsEnabled = true;
      await (component as any).resolveMenuItems();
      type('hello');
      const shown = [...(component as any).configuredMenuItems.keys()].find((item: any) => item.id === 'mention');
      (component as any).handleMenuItemSelect({ detail: { item: shown, parent: null }, stopPropagation: jest.fn() });

      expect(textarea.value).toBe('hello @');
      expect(queries).toHaveBeenLastCalledWith('');
      expect((component as any).menuItemSelect.emit).toHaveBeenCalledWith({ item: UPMADE_CHAT_BOX_MENU_MENTION_ITEM, parent: null });
    });
  });
});

