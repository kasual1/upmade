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
  describe('agent menu', () => {
    const items = [
      { id: 'pink', label: 'Pink', icon: 'bot' as const, color: '#FF6AB5' },
      { id: 'green', label: 'Green', mentionLabel: 'Green 2', icon: 'bot' as const, color: '#4ADE80' },
    ];
    const isAgentButton = (node: any) => node?.props?.class?.['chat-add-agent'] === true;

    const isAddAgentPill = (node: any) => node?.props?.class?.['chat-add-agent-pill'] === true;
    const added = [{ id: 'pink-1', label: 'Pink', color: '#FF6AB5' }];
    const isOpen = (component: UpmadeChatBox) => !!component.agentMenuAnchor && !component.isAgentMenuClosing;
    const reset = (component: UpmadeChatBox) => {
      component.agentMenuAnchor = null;
      component.isAgentMenuClosing = false;
    };
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('shows a "+" after the agents only with mentions on and agents to add', () => {
      const component = new UpmadeChatBox();
      component.agents = added;
      component.agentMentionItems = items;
      component.agentMentionsEnabled = false;
      expect(findNode(component.render(), isAgentButton)).toBeNull();

      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = [];
      expect(findNode(component.render(), isAgentButton)).toBeNull();

      component.agentMentionItems = items;
      expect(findNode(component.render(), isAgentButton)).not.toBeNull();
    });

    it('offers "Add agent" above the box instead while no agent is there', () => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = items;
      component.agents = [];

      const tree = component.render();
      expect(findNode(tree, isAgentButton)).toBeNull();
      const pill = findNode(tree, isAddAgentPill);
      expect(findNode(pill, node => typeof node === 'string' && node === 'Add agent') ?? pill.children.flat()).toBeTruthy();

      (component as any).addAgentPillRef = { id: 'pill' };
      pill.props.onClick({ stopPropagation: () => {} });
      expect(component.agentMenuAnchor).toEqual({ id: 'pill' });

      component.agents = added;
      expect(findNode(component.render(), isAddAgentPill)).toBeNull();
    });

    it('shows the first agent as the picker does on "Add agent": its face with hands and no cheeks, hidden from screen readers', () => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = [{ id: 'board', label: 'Board', icon: 'plus' as const, children: [{ ...items[0], shape: 'squircle' as const }, items[1]] }];
      component.agents = [];

      const pill = findNode(component.render(), isAddAgentPill);
      const icon = findNode(pill, (node: any) => node?.props?.class === 'chat-add-agent-icon');
      expect(icon.props['aria-hidden']).toBe('true');
      const face = findNode(icon, (node: any) => node?.props?.class === 'chat-agent-face');
      expect(findNode(face, (node: any) => node?.type === 'path' && node.props?.fill === '#FF6AB5')).not.toBeNull();
      expect(findNode(face, (node: any) => node?.props?.class?.['chat-agent-hand-left'] === true)).not.toBeNull();
      expect(findNode(face, (node: any) => node?.type === 'ellipse')).toBeNull();
    });

    it('opens the "+" menu where the agents row is, right above the box at its left edge, not over the box', () => {
      const component = new UpmadeChatBox();
      component.menuItems = [{ id: 'selection', label: 'Objects' }];
      const box = { id: 'box' } as unknown as HTMLDivElement;
      (component as any).boxRef = box;

      const portal = findNode(component.render(), (node: any) => node?.type === 'upmade-portal');
      expect(portal.props).toMatchObject({ positionTarget: box, position: 'above-start', offsetX: 0, offsetY: 8, animated: true });
      // Shorter rows than the editor's other menus.
      const menu = findNode(portal, (node: any) => node?.type === 'upmade-drilldown-menu');
      expect(menu.props.style['--upmade-menu-item-height']).toBe('var(--upmade-chat-box-menu-item-height, 32px)');
    });

    it('gives the "+" menu rows of at least 44px on touch screens', () => {
      const originalMatchMedia = window.matchMedia;
      window.matchMedia = ((query: string) => ({ matches: query === '(pointer: coarse)' })) as unknown as typeof window.matchMedia;
      try {
        const component = new UpmadeChatBox();
        component.menuItems = [{ id: 'selection', label: 'Objects' }];
        const portal = findNode(component.render(), (node: any) => node?.type === 'upmade-portal');
        const menu = findNode(portal, (node: any) => node?.type === 'upmade-drilldown-menu');
        expect(menu.props.style).toMatchObject({
          '--upmade-menu-item-height': 'max(var(--upmade-chat-box-menu-item-height, 32px), 44px)',
          '--upmade-menu-item-min-height': 'max(var(--upmade-chat-box-menu-item-height, 32px), 44px)',
          '--upmade-menu-item-padding': '0 12px',
        });
      } finally {
        window.matchMedia = originalMatchMedia;
      }
    });

    it('dims the agents row while the "+" menu is open', () => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = items;
      component.agents = [];
      const row = () => findNode(component.render(), (node: any) => node?.props?.class?.['chat-agents-row']);
      expect(row().props.class['is-menu-open']).toBe(false);

      component.menuAnchor = {} as HTMLElement;
      expect(row().props.class['is-menu-open']).toBe(true);
      component.menuAnchor = null;
      expect(row().props.class['is-menu-open']).toBe(false);
    });

    it('hides "Add agent", the "+" after the agents and their shortcut by default', () => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.agentMentionItems = items;
      component.agents = [];
      expect(component.isAddAgentVisible).toBe(false);
      expect(findNode(component.render(), isAddAgentPill)).toBeNull();

      // Agents already there still show, without the "+".
      component.agents = added;
      const tree = component.render();
      expect(findNode(tree, (node: any) => node?.type === 'upmade-chat-agents')).not.toBeNull();
      expect(findNode(tree, isAgentButton)).toBeNull();

      // The right Alt key with "+" types as usual and opens nothing.
      (component as any).agentMenuButtonRef = { id: 'plus' };
      const pressed = {
        key: '+',
        code: 'Equal',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: true,
        repeat: false,
        isComposing: false,
        getModifierState: (name: string) => name === 'AltGraph',
        preventDefault: jest.fn(),
        stopPropagation: jest.fn(),
        composedPath: () => [],
      } as any;
      component.handleWindowKeyDown(pressed);
      expect(pressed.preventDefault).not.toHaveBeenCalled();
      expect(component.agentMenuAnchor).toBeNull();
    });

    it('toggles the menu with the right Alt key and "+", at the visible button, without typing the key', () => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = items;
      component.agents = [];
      (component as any).addAgentPillRef = { id: 'pill' };
      (component as any).agentMenuButtonRef = { id: 'plus' };
      const event = (init: Partial<KeyboardEvent> & { altGraph?: boolean }) =>
        ({
          key: '+',
          code: 'Equal',
          shiftKey: false,
          ctrlKey: false,
          metaKey: false,
          altKey: true,
          repeat: false,
          isComposing: false,
          getModifierState: (name: string) => name === 'AltGraph' && !!init.altGraph,
          preventDefault: jest.fn(),
          stopPropagation: jest.fn(),
          composedPath: () => [],
          ...init,
        }) as any;
      const press = (init: Partial<KeyboardEvent> & { altGraph?: boolean }) => {
        const pressed = event(init);
        component.handleWindowKeyDown(pressed);
        return pressed;
      };
      const holdRightAlt = () => component.handleWindowKeyDown(event({ key: 'Alt', code: 'AltRight' }));
      const releaseRightAlt = () => component.handleWindowKeyUp(event({ key: 'Alt', code: 'AltRight', altKey: false }));

      // The left Alt key with "+" is not the shortcut.
      expect(press({}).preventDefault).not.toHaveBeenCalled();
      expect(component.agentMenuAnchor).toBeNull();

      // US layout: the right Alt key with "=" or Shift+"=".
      holdRightAlt();
      expect(press({ key: '=' }).preventDefault).toHaveBeenCalled();
      expect(component.agentMenuAnchor).toEqual({ id: 'pill' });
      press({ shiftKey: true });
      expect(isOpen(component)).toBe(false);
      jest.runAllTimers();
      expect(component.agentMenuAnchor).toBeNull();
      releaseRightAlt();
      expect(press({}).preventDefault).not.toHaveBeenCalled();

      // German layout: AltGr (Ctrl+Alt, AltGraph) on the "+" key types "~", which it does not.
      component.agents = added;
      expect(press({ key: '~', code: 'BracketRight', ctrlKey: true, altGraph: true }).preventDefault).toHaveBeenCalled();
      expect(component.agentMenuAnchor).toEqual({ id: 'plus' });

      // The right Option key with "+" on macOS.
      reset(component);
      holdRightAlt();
      press({ key: '≠' });
      expect(component.agentMenuAnchor).toEqual({ id: 'plus' });

      // Any other key with the right Alt key, and the right Alt key let go of with the page's focus, are not.
      reset(component);
      expect(press({ key: ']', code: 'BracketRight' }).preventDefault).not.toHaveBeenCalled();
      component.handleWindowBlur();
      expect(press({}).preventDefault).not.toHaveBeenCalled();
      expect(component.agentMenuAnchor).toBeNull();
    });

    it('gives focus back to where it was when Escape closes the picker, never to the "+" it was opened at', () => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = items;
      component.agents = added;
      const plus = { id: 'plus', isConnected: true, focus: jest.fn() };
      (component as any).agentMenuButtonRef = plus;
      const shadowRoot = { activeElement: null as any };
      (component as any).host = { shadowRoot };
      const pick = Object.assign(document.createElement('button'), { blur: jest.fn() });
      (component as any).agentMenuRef = { contains: (node: any) => node === pick, querySelector: () => pick };
      const openWithShortcut = () => (component as any).toggleAgentMenu(new KeyboardEvent('keydown'), plus as any);
      const escape = () => component.handleWindowKeyDownCapture({ key: 'Escape', isComposing: false, preventDefault: jest.fn(), stopPropagation: jest.fn() } as any);

      // Opened with nothing focused: the agent it focused lets go of focus.
      openWithShortcut();
      shadowRoot.activeElement = pick;
      escape();
      expect(pick.blur).toHaveBeenCalled();
      expect(plus.focus).not.toHaveBeenCalled();

      // Opened while typing: back to the input.
      jest.runAllTimers();
      const input = Object.assign(document.createElement('textarea'), { focus: jest.fn() });
      document.body.append(input);
      shadowRoot.activeElement = input;
      openWithShortcut();
      shadowRoot.activeElement = pick;
      escape();
      expect(input.focus).toHaveBeenCalled();
      expect(plus.focus).not.toHaveBeenCalled();
      input.remove();
    });

    it('closes with Escape wherever focus is, e.g. opened with the pointer while typing, and keeps the key from the rest of the page', () => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = items;
      component.agents = added;
      const plus = { id: 'plus' };
      (component as any).agentMenuButtonRef = plus;
      const key = (init: Partial<KeyboardEvent>) => {
        const event = { key: 'Escape', isComposing: false, preventDefault: jest.fn(), stopPropagation: jest.fn(), ...init } as any;
        component.handleWindowKeyDownCapture(event);
        return event;
      };

      // Closed: Escape is left alone, e.g. for the input to let go of focus.
      expect(key({}).stopPropagation).not.toHaveBeenCalled();

      // Opened with a click, focus stays in the input.
      (component as any).toggleAgentMenu({ stopPropagation: jest.fn() } as any, plus as any);
      expect(key({ key: 'a' }).stopPropagation).not.toHaveBeenCalled();
      expect(key({ isComposing: true }).stopPropagation).not.toHaveBeenCalled();
      const escape = key({});
      expect(escape.preventDefault).toHaveBeenCalled();
      expect(escape.stopPropagation).toHaveBeenCalled();
      expect(isOpen(component)).toBe(false);
    });

    it('opens a row of agent faces centred over the agents and emits the picked one without changing the text', () => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = items;
      component.agents = added;
      component.value = 'Hello';
      const emitSelect = jest.fn();
      Object.defineProperty(component, 'agentMentionItemSelect', { value: { emit: emitSelect } });

      const button = findNode(component.render(), isAgentButton);
      (component as any).agentMenuButtonRef = { id: 'anchor' };
      button.props.onClick({ stopPropagation: () => {} });
      expect(component.agentMenuAnchor).toEqual({ id: 'anchor' });

      const tree = component.render();
      const row = findNode(tree, node => node?.props?.class?.['chat-agents-row']);
      expect(row.props.class['is-picking']).toBe(true);
      const menu = findNode(row, node => node?.props?.class?.['chat-agent-menu']);
      expect(menu.props.role).toBe('menu');
      const picks: any[] = [];
      findNode(menu, node => {
        if (node?.props?.class === 'chat-agent-pick') {
          picks.push(node);
        }
        return false;
      });
      expect(picks.map(pick => pick.props['aria-label'])).toEqual(['Pink', 'Green']);
      // Each agent has its round hands and no blushing cheeks.
      const nodesOf = (pick: any) => {
        const found: any[] = [];
        findNode(pick, node => (node && typeof node === 'object' && !Array.isArray(node) ? (found.push(node), false) : false));
        return found;
      };
      const hands = nodesOf(picks[0]).filter(node => node.props?.class?.['chat-agent-hand']);
      expect(hands.map(hand => hand.props.class['chat-agent-hand-left'])).toEqual([true, false]);
      expect(nodesOf(picks[0]).filter(node => node.type === 'ellipse')).toHaveLength(0);
      picks[1].props.onClick();

      expect(emitSelect).toHaveBeenCalledWith({ item: items[1], parent: null });
      expect(isOpen(component)).toBe(false);
      jest.runAllTimers();
      expect(component.agentMenuAnchor).toBeNull();
      expect(component.value).toBe('Hello');
    });
  });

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

  describe('startMention', () => {
    const setUp = (value: string, caret: number, caretEnd = caret) => {
      const component = new UpmadeChatBox();
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.agentMentionItems = [{ id: 'pink', label: 'Pink' }];
      // The test DOM's textarea has no selection, so a stand-in with the parts the box uses.
      const textarea = {
        value,
        selectionStart: caret,
        selectionEnd: caretEnd,
        focus: jest.fn(),
        setSelectionRange(start: number, end: number) {
          this.selectionStart = start;
          this.selectionEnd = end;
        },
      };
      component.value = value;
      (component as any).textareaRef = textarea;
      (component as any).expandIfOverflowing = jest.fn();
      (component as any).scheduleCaretUpdate = jest.fn();
      (component as any).isFocused = true;
      (component as any).agentMentionQueryChange = { emit: jest.fn() };
      return { component, textarea };
    };
    afterEach(() => (document.body.innerHTML = ''));

    it('types "@" at the caret and opens the @ menu', async () => {
      const { component, textarea } = setUp('', 0);
      await component.startMention();
      expect([component.value, textarea.selectionStart]).toEqual(['@', 1]);
      expect((component as any).agentMentionTrigger).toEqual({ start: 0, query: '' });
    });

    it('puts a space before it after a word, and none after a space', async () => {
      const first = setUp('Draw a cat', 10);
      await first.component.startMention();
      expect(first.component.value).toBe('Draw a cat @');
      expect((first.component as any).agentMentionTrigger).toEqual({ start: 11, query: '' });

      const second = setUp('Draw ', 5);
      await second.component.startMention();
      expect(second.component.value).toBe('Draw @');
    });

    it('replaces selected text, and does nothing while disabled', async () => {
      const { component } = setUp('Draw a cat', 5, 10);
      await component.startMention();
      expect(component.value).toBe('Draw @');

      const disabled = setUp('Hi', 2);
      disabled.component.disabled = true;
      await disabled.component.startMention();
      expect(disabled.component.value).toBe('Hi');
    });
  });

  it("blinks the caret in the addressed agent's colour, else in the theme's", () => {
    const component = new UpmadeChatBox();
    const caret = () => findNode(component.render(), node => node?.props?.class === 'chat-caret');
    expect(caret().props.style).toBeUndefined();

    component.agent = { id: 'pink', agentId: 'pink', label: 'Pink', icon: 'bot', color: '#FF6AB5' };
    expect(caret().props.style).toEqual({ '--chat-caret-agent-color': '#FF6AB5' });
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

    it('renders an empty, polite chip row at the top of the card, above the input', () => {
      const tree = new UpmadeChatBox().render();
      // Without agents, only the card shows.
      const children = tree.children.filter(Boolean);
      expect(children).toHaveLength(1);
      expect(children[0].props.class).toBe('chat-box');

      const inCard = children[0].children.filter(Boolean);
      const row = inCard.find((node: any) => node.props?.class === 'chat-chips');
      expect(row.props['aria-live']).toBe('polite');
      expect(inCard.indexOf(row)).toBeLessThan(inCard.findIndex((node: any) => node.props?.class?.['chat-input-container']));
      expect(findNode(row, byClass('chat-chip'))).toBeNull();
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
      component.terms = { 'chatBox.menu': 'Add', 'chatBox.menu.selection': 'Objects', 'chatBox.menu.agent': 'Agents', 'chatBox.menu.back': 'Zurück' } as UpmadeChatBox['terms'];
      component.menuItems = [
        { id: 'image', label: 'chatBox.menu.selection', icon: 'image', children: [{ id: 'nested', label: 'chatBox.menu.agent' }, { id: 'gone', label: 'Gone', isVisible: false }] },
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
        { id: 'image', label: 'Objects', icon: 'image', children: [{ id: 'nested', label: 'Agents', children: undefined }] },
        { id: 'plain', label: 'Plain', children: undefined },
      ]);
      expect(menu(component).props.backLabel).toBe('Zurück');
      expect(menuButton(component).props['aria-expanded']).toBe('true');
    });

    it('never changes the configured items', async () => {
      const component = new UpmadeChatBox();
      component.terms = { 'chatBox.menu.selection': 'Objects' };
      const child = { id: 'child', label: 'chatBox.menu.selection' };
      const parent = { id: 'parent', label: 'chatBox.menu.selection', children: [child] };
      component.menuItems = [parent];
      await open(component);

      const [shownParent] = component.visibleMenuItems;
      expect(shownParent).not.toBe(parent);
      expect(shownParent.children[0]).not.toBe(child);
      expect(parent).toEqual({ id: 'parent', label: 'chatBox.menu.selection', children: [child] });
      expect(child).toEqual({ id: 'child', label: 'chatBox.menu.selection' });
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
      const item = { id: 'image', label: 'chatBox.menu.selection', action };
      component.menuItems = [item];
      const emit = jest.fn();
      Object.defineProperty(component, 'menuItemSelect', { value: { emit } });
      await open(component);
      const textarea = { focus: jest.fn() };
      (component as any).textareaRef = textarea;

      select(component, component.visibleMenuItems[0]);

      // Focus goes back to the input, so the box stays as it was.
      expect(textarea.focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(action).toHaveBeenCalledWith(item, null);
      expect(emit).toHaveBeenCalledWith({ item, parent: null });
      expect(component.menuAnchor).toBeNull();
    });

    describe('on touch screens', () => {
      const portal = (component: UpmadeChatBox) => findNode(component.render(), node => node?.type === 'upmade-portal');
      let originalMatchMedia: typeof window.matchMedia;
      let isTouch: boolean;

      beforeEach(() => {
        originalMatchMedia = window.matchMedia;
        isTouch = true;
        window.matchMedia = ((query: string) => ({ matches: query === '(pointer: coarse)' && isTouch })) as unknown as typeof window.matchMedia;
      });

      afterEach(() => {
        window.matchMedia = originalMatchMedia;
      });

      /** A box with one item whose input is focused (or not), as while the virtual keyboard is open. */
      const setup = (inputFocused: boolean) => {
        const component = new UpmadeChatBox() as any;
        const textarea = { focus: jest.fn() };
        component.textareaRef = textarea;
        Object.defineProperty(component, 'host', { value: { shadowRoot: { activeElement: inputFocused ? textarea : null } } });
        component.menuItems = [{ id: 'plain', label: 'Plain' }];
        return component as UpmadeChatBox;
      };

      it('leaves the focus in the input while typing, so the virtual keyboard stays open', async () => {
        const component = setup(true);
        await open(component);

        // Neither the portal nor the menu takes the focus, and pressing a row keeps it where it is.
        expect(portal(component).props.autoFocus).toBe(false);
        expect(menu(component).props.virtualFocus).toBe(true);
      });

      it('moves the focus into the menu without a focused input, and always with a mouse', async () => {
        const unfocused = setup(false);
        await open(unfocused);
        expect(portal(unfocused).props.autoFocus).toBe(true);
        expect(menu(unfocused).props.virtualFocus).toBe(false);

        isTouch = false;
        const desktop = setup(true);
        await open(desktop);
        expect(portal(desktop).props.autoFocus).toBe(true);
        expect(menu(desktop).props.virtualFocus).toBe(false);
      });

      it('forwards the menu keys from the input, and closes the menu on Escape without taking the focus', async () => {
        const component = setup(true) as any;
        await open(component);
        const dispatched: KeyboardEvent[] = [];
        menu(component).props.ref({
          isConnected: true,
          dispatchEvent: (event: KeyboardEvent) => {
            dispatched.push(event);
            if (event.key === 'ArrowDown') event.preventDefault();
            return true;
          },
        });

        const arrow = { key: 'ArrowDown', preventDefault: jest.fn(), stopPropagation: jest.fn() };
        expect(component.handleMenuKeyDown(arrow)).toBe(true);
        expect(dispatched.map(event => event.key)).toEqual(['ArrowDown']);
        expect(arrow.preventDefault).toHaveBeenCalled();

        // Typing goes on in the input.
        expect(component.handleMenuKeyDown({ key: 'a', preventDefault: jest.fn(), stopPropagation: jest.fn() })).toBe(false);

        const escape = { key: 'Escape', preventDefault: jest.fn(), stopPropagation: jest.fn() };
        expect(component.handleMenuKeyDown(escape)).toBe(true);
        // Kept from the portal, which would move the focus to the "+".
        expect(escape.stopPropagation).toHaveBeenCalled();
        expect(component.menuAnchor).toBeNull();
      });

      it('keeps the input focused when a row of the menu is pressed, though the portal moved the menu out of the box', async () => {
        const component = setup(true) as any;
        const textarea = { focus: jest.fn(), blur: jest.fn() };
        component.textareaRef = textarea;
        component.host.shadowRoot.activeElement = textarea;
        await open(component);
        const drilldown = {};
        menu(component).props.ref(drilldown);

        component.handleDocumentPointerDown({ composedPath: () => [{}, drilldown, document.body] });
        expect(textarea.blur).not.toHaveBeenCalled();

        // A press elsewhere still lets go of the input.
        component.handleDocumentPointerDown({ composedPath: () => [document.body] });
        expect(textarea.blur).toHaveBeenCalledTimes(1);
      });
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

    it('keeps a box that expanded as its text grew expanded while the "+" and its menu have focus, until focus leaves the box', async () => {
      const component = new UpmadeChatBox() as any;
      const shadowRoot = { activeElement: null as unknown };
      Object.defineProperty(component, 'host', { value: { shadowRoot } });
      component.menuItems = [{ id: 'plain', label: 'Plain' }];
      const textarea = { scrollTop: 0, scrollLeft: 0 };
      component.textareaRef = textarea;
      component.mode = 'expanded';
      component.isAutoExpanded = true;
      // Runs the check after the menu closed at once; other frames (the input's height) are not part of this.
      const raf = jest.spyOn(globalThis as any, 'requestAnimationFrame').mockImplementation((callback: any) => {
        if (callback === component.collapseIfFocusLeft) callback(0);
        return 0;
      });
      const button = menuButton(component);
      const element = {} as HTMLButtonElement;
      button.props.ref(element);

      // Pressing the "+" keeps the focused input focused.
      shadowRoot.activeElement = textarea;
      const press = { preventDefault: jest.fn() };
      button.props.onMouseDown(press);
      expect(press.preventDefault).toHaveBeenCalled();

      // Focus moving to the "+", then into its menu, keeps the box expanded.
      component.handleBlur({ relatedTarget: element });
      await button.props.onClick({ stopPropagation: jest.fn() });
      shadowRoot.activeElement = null;
      button.props.onBlur();
      component.handleBlur({ relatedTarget: null });
      expect(component.mode).toBe('expanded');

      // Closed with focus back in the input (e.g. "Mention"): still expanded.
      shadowRoot.activeElement = textarea;
      component.closeMenu();
      expect(component.mode).toBe('expanded');

      // Closed with focus outside the box: it collapses.
      await button.props.onClick({ stopPropagation: jest.fn() });
      shadowRoot.activeElement = null;
      component.closeMenu();
      expect(component.mode).toBe('collapsed');
      raf.mockRestore();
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

  describe('addressed agent', () => {
    const pink = { id: 'pink', agentId: 'pink', label: 'Pink', icon: 'bot' as const, color: '#FF6AB5' };
    const render = (component: UpmadeChatBox) => component.render();
    const input = (component: UpmadeChatBox) => findNode(render(component), node => node?.type === 'textarea');

    it('shows the agents above the chips, with the addressed one selected, and addresses the placeholder to it', () => {
      const component = new UpmadeChatBox();
      component.terms = { 'chatBox.agentPlaceholder': 'Nachricht an {name}...' };
      expect(input(component).props.placeholder).toBe('Ask the AI...');

      const agents = [{ id: 'pink', label: 'Pink', color: '#FF6AB5' }, { id: 'green', label: 'Green' }];
      component.agents = agents;
      component.agent = pink;
      component.chips = [{ id: 'page', label: 'Page' }];
      const children = render(component).children.filter(Boolean);
      expect(children[0].props.class['chat-agents-row']).toBe(true);
      const row = children[0].children.filter(Boolean)[0];
      expect(row.type).toBe('upmade-chat-agents');
      expect(row.props.agents).toBe(agents);
      expect(row.props.selectedId).toBe('pink');
      expect(children[1].props.class).toBe('chat-box');
      expect(input(component).props.placeholder).toBe('Nachricht an Pink...');
      // An app's own placeholder stays.
      component.placeholder = 'Type here';
      expect(input(component).props.placeholder).toBe('Type here');
    });

    it('forwards clicks and removals of its agents as agentSelect and agentRemove', () => {
      const component = new UpmadeChatBox();
      const select = jest.fn();
      const remove = jest.fn();
      Object.defineProperty(component, 'agentSelect', { value: { emit: select } });
      Object.defineProperty(component, 'agentRemove', { value: { emit: remove } });
      const green = { id: 'green', label: 'Green' };
      component.agents = [green];
      const bar = findNode(render(component), node => node?.type === 'upmade-chat-agents');

      const clicked = { detail: green, stopPropagation: jest.fn() };
      bar.props.onChatAgentSelect(clicked);
      bar.props.onChatAgentRemove({ detail: green, stopPropagation: jest.fn() });

      expect(clicked.stopPropagation).toHaveBeenCalled();
      expect(select).toHaveBeenCalledWith(green);
      expect(remove).toHaveBeenCalledWith(green);
    });

    it('lets go of the selected agent with Backspace in the empty input', () => {
      const component = new UpmadeChatBox();
      const remove = jest.fn();
      Object.defineProperty(component, 'agentSelect', { value: { emit: remove } });
      component.agent = pink;
      (component as any).scheduleCaretUpdate = jest.fn();

      const press = (value: string) => {
        (component as any).textareaRef = { value, selectionStart: value.length, selectionEnd: value.length };
        const event = { key: 'Backspace', shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, isComposing: false, preventDefault: jest.fn(), stopPropagation: jest.fn() };
        (component as any).handleKeyDown(event);
        return event;
      };
      // Text to delete first: Backspace deletes it as usual.
      expect(press('hi').preventDefault).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      expect(press('').preventDefault).toHaveBeenCalled();
      expect(remove).toHaveBeenCalledWith(null);
    });

    it('selects the next agent on Alt+Q, the first after the last, but not from another input', () => {
      const component = new UpmadeChatBox();
      const select = jest.fn();
      Object.defineProperty(component, 'agentSelect', { value: { emit: select } });
      Object.defineProperty(component, 'host', { value: document.createElement('upmade-chat-box') });
      const green = { id: 'green', label: 'Green' };
      const yellow = { id: 'yellow', label: 'Yellow' };
      component.agents = [{ id: 'pink', label: 'Pink' }, green, yellow];
      const press = (extra: Record<string, unknown> = {}, target: EventTarget = document.body) => {
        // On macOS, Option+Q types "œ": the key's place counts.
        const event = { key: 'œ', code: 'KeyQ', altKey: true, shiftKey: false, ctrlKey: false, metaKey: false, isComposing: false, repeat: false, composedPath: () => [target], preventDefault: jest.fn(), ...extra };
        component.handleWindowKeyDown(event as unknown as KeyboardEvent);
        return event;
      };

      // None selected: the first.
      expect(press().preventDefault).toHaveBeenCalled();
      expect(select).toHaveBeenLastCalledWith(component.agents[0]);
      component.agent = { id: 'pink', agentId: 'pink', label: 'Pink' };
      press();
      expect(select).toHaveBeenLastCalledWith(green);
      component.agent = { id: 'yellow', agentId: 'yellow', label: 'Yellow' };
      press({ repeat: true });
      expect(select).toHaveBeenLastCalledWith(component.agents[0]);

      select.mockClear();
      expect(press({}, document.createElement('input')).preventDefault).not.toHaveBeenCalled();
      press({ ctrlKey: true });
      press({ code: 'KeyW' });
      expect(select).not.toHaveBeenCalled();

      // A single agent that is selected stays selected.
      component.agents = [yellow];
      press();
      expect(select).not.toHaveBeenCalled();
    });

    it('focuses the input on setFocus', async () => {
      const component = new UpmadeChatBox();
      const focus = jest.fn();
      (component as any).textareaRef = { focus };
      await component.setFocus();
      expect(focus).toHaveBeenCalled();
    });
  });

  describe('"@" agent mentions', () => {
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
      component.agentMentionsEnabled = true;
      component.isAddAgentVisible = true;
      component.mentionItems = items as any;
      component.isFocused = true;
      const queries = jest.fn();
      const selects = jest.fn();
      Object.defineProperty(component, 'agentMentionQueryChange', { value: { emit: queries } });
      Object.defineProperty(component, 'mentionItemSelect', { value: { emit: selects } });
      const removes = jest.fn();
      Object.defineProperty(component, 'mentionItemRemove', { value: { emit: removes } });

      /** The drill-down the menu renders, as its props. */
      const drilldown = () => findNode(component.render(), node => node?.type === 'upmade-drilldown-menu' && node.props?.virtualFocus)?.props;
      /**
       * Stands in for the drill-down's element, which handles the keys the box forwards (its own spec covers it): a
       * highlight that a new `highlightKey` puts on the first item, ↑ and ↓ to move it, Enter and Tab to pick.
       */
      const menu = {
        isConnected: true,
        index: 0,
        key: undefined as string | undefined,
        forwarded: [] as string[],
        sync() {
          const props = drilldown();
          if (props && props.highlightKey !== this.key) {
            this.key = props.highlightKey;
            this.index = 0;
          }
          return props;
        },
        dispatchEvent(event: KeyboardEvent) {
          this.forwarded.push(event.key);
          const props = this.sync();
          const count = props?.items.length ?? 0;
          switch (event.key) {
            case 'ArrowDown':
              this.index = (this.index + 1) % count;
              break;
            case 'ArrowUp':
              this.index = (this.index - 1 + count) % count;
              break;
            case 'Enter':
            case 'Tab':
              if (event.shiftKey) return true;
              props.onItemSelect({ detail: { item: props.items[this.index], parent: null }, stopPropagation: jest.fn() });
              break;
            default:
              return true;
          }
          event.preventDefault();
          return false;
        },
      };
      (component as any).agentMentionMenuRef = menu;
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
      /** The menu's first level, as labels with whether each is highlighted. */
      const options = () => {
        const props = menu.sync();
        return props ? props.items.map((item: { label: string }, index: number) => [item.label, index === menu.index]) : [];
      };
      /** Picks an item of the drill-down as a click does, with the item whose level shows it. */
      const pick = (item: any, parent: any = null) => drilldown().onItemSelect({ detail: { item, parent }, stopPropagation: jest.fn() });
      const input = () => findNode(component.render(), node => node?.type === 'textarea');
      return { component, textarea, queries, selects, removes, type, press, options, input, drilldown, menu, pick };
    }

    it('removes a mention as a whole with Backspace at its end or inside it, and Delete at its start, and reports it', () => {
      const { component, textarea, type, press, removes } = setup();
      type('ask @tim');
      press('Enter');
      type('now');
      expect(textarea.value).toBe('ask @Tim now');

      // Right after the mention: Backspace takes all of it.
      textarea.setSelectionRange(8, 8);
      const backspace = press('Backspace');
      expect(backspace.preventDefault).toHaveBeenCalled();
      expect(textarea.value).toBe('ask  now');
      expect(component.value).toBe('ask  now');
      expect(removes).toHaveBeenCalledTimes(1);
      expect(removes).toHaveBeenCalledWith(items[1]);
      expect((component as any).mentions).toEqual([]);

      // Plain text: Backspace is left to the input.
      textarea.setSelectionRange(3, 3);
      expect(press('Backspace').preventDefault).not.toHaveBeenCalled();

      // Inside a mention, and Delete at its start.
      textarea.value = component.value = '';
      textarea.setSelectionRange(0, 0);
      type('@sh');
      press('Enter');
      expect(textarea.value).toBe('@Shape ');
      textarea.setSelectionRange(3, 3);
      press('Backspace');
      expect(textarea.value).toBe(' ');
      type('@sh');
      press('Enter');
      textarea.setSelectionRange(1, 1);
      press('Delete');
      expect(textarea.value).toBe(' ');
      expect(removes).toHaveBeenCalledTimes(3);
    });

    it('reports a mention once its text is gone however it was edited, and only once none of it is left', () => {
      const { textarea, type, press, removes } = setup();
      type('@sh');
      press('Enter');
      type('and @sh');
      press('Enter');
      expect(textarea.value).toBe('@Shape and @Shape ');

      // One of the two goes: the mention stays.
      textarea.setSelectionRange(0, 6);
      type('');
      expect(removes).not.toHaveBeenCalled();
      // Typing into the other one breaks it.
      textarea.setSelectionRange(8, 8);
      type('x');
      expect(textarea.value).toBe(' and @Shxape ');
      expect(removes).toHaveBeenCalledWith(items[2]);
    });

    it('reports the mentions a selection takes with it, also when it takes all the text', () => {
      const { component, textarea, type, press, removes } = setup();
      // As in the browser, setting the value runs its watcher at once, which forgets the mentions of an empty text.
      let value = '';
      Object.defineProperty(component, 'value', {
        get: () => value,
        set: (next: string) => {
          value = next;
          component.onValueChange(next);
        },
      });
      type('@sh');
      press('Enter');
      type('and @ti');
      press('Enter');
      expect(textarea.value).toBe('@Shape and @Tim ');

      // A selection from inside "@Shape" to the end of "and" goes: that mention is cut, the other stays.
      textarea.setSelectionRange(3, 10);
      type('');
      expect(textarea.value).toBe('@Sh @Tim ');
      expect(removes.mock.calls).toEqual([[items[2]]]);

      // Select all and delete: the rest goes too.
      textarea.setSelectionRange(0, textarea.value.length);
      type('');
      expect(removes.mock.calls).toEqual([[items[2]], [items[1]]]);
      expect((component as any).mentions).toEqual([]);
    });

    it('keeps mentions of entries with the same name apart, and reports each one that goes', () => {
      const { component, textarea, type, pick, drilldown, removes } = setup();
      const other = { id: 'shape-2', label: 'Shape', icon: 'shapes', keywords: ['Shape'] };
      component.mentionItems = [...items, other] as any;
      const pickShape = (id: string) => {
        type('@sha');
        pick(drilldown().items.find((item: any) => (component as any).agentMentionDrilldownCache.sources.get(item)?.id === id));
      };
      pickShape('shape');
      type('and ');
      pickShape('shape-2');
      expect(textarea.value).toBe('@Shape and @Shape ');
      expect((component as any).mentions.map((mention: any) => [mention.start, mention.item.id])).toEqual([
        [0, 'shape'],
        [11, 'shape-2'],
      ]);

      // The first one goes with Backspace: only its entry is reported, the other mention moves along.
      textarea.setSelectionRange(6, 6);
      (component as any).handleKeyDown({ key: 'Backspace', preventDefault: jest.fn(), stopPropagation: jest.fn() });
      expect(textarea.value).toBe(' and @Shape ');
      expect(removes.mock.calls).toEqual([[items[2]]]);
      expect((component as any).mentions.map((mention: any) => [mention.start, mention.item.id])).toEqual([[5, 'shape-2']]);

      // Select all and delete: the other one is reported too.
      textarea.setSelectionRange(0, textarea.value.length);
      type('');
      expect(removes.mock.calls).toEqual([[items[2]], [other]]);
    });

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

      type('ti');
      expect(queries).toHaveBeenLastCalledWith('ti');
      expect(options()).toEqual([
        ['Tim', true],
        ['Pomodoro Timer', false],
      ]);
    });

    it('moves the highlight with the arrow keys and picks with Enter, writing the mention in place of what was typed', () => {
      const { component, textarea, type, press, queries, options, selects } = setup();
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
      expect(selects).toHaveBeenLastCalledWith({ item: items[0], parent: null });
      expect(queries).toHaveBeenLastCalledWith(null);
      expect(options()).toEqual([]);
      expect((component as any).chatSubmit.emit).not.toHaveBeenCalled();
    });

    it('picks with Tab and from the drill-down, and leaves Shift+Enter to the text', () => {
      const { textarea, type, press, drilldown, pick } = setup();
      type('@sh');
      press('Tab');
      expect(textarea.value).toBe('@Shape ');

      type('draw it @');
      const shiftEnter = press('Enter', { shiftKey: true });
      expect(shiftEnter.preventDefault).not.toHaveBeenCalled();

      pick(drilldown().items[0]);
      expect(textarea.value).toBe('@Shape draw it @Pomodoro Timer ');
    });

    it('shows the items in a drill-down that leaves the focus in the input, with entries that open their children', () => {
      const { component, type, drilldown, input } = setup();
      component.mentionItems = [
        { id: 'board', label: 'Board agent', icon: 'bot', color: '#123456' },
        { id: 'new', label: 'New Agent', icon: 'plus', children: [{ id: 'pink', label: 'Pink', icon: 'bot', color: '#FF6AB5' }] },
      ];
      component.terms = { 'chatBox.menu.back': 'Zurück', 'chatBox.agentMentions': 'Agenten' };
      type('@');

      const props = drilldown();
      expect(props.virtualFocus).toBe(true);
      expect(props.backLabel).toBe('Zurück');
      expect(props['aria-label']).toBe('Agenten');
      expect(props.items).toEqual([
        { id: 'board', label: 'Board agent', icon: 'bot', iconColor: '#123456', children: undefined },
        { id: 'new', label: 'New Agent', icon: 'plus', iconColor: undefined, children: [{ id: 'pink', label: 'Pink', icon: 'bot', iconColor: '#FF6AB5', children: undefined }] },
      ]);
      // The same items for the same query, so the drill-down keeps its level and highlight across renders.
      expect(drilldown().items).toBe(props.items);
      expect(input().props['aria-autocomplete']).toBe('list');
    });

    it('filters level by level, keeping an entry with children while some of them match', () => {
      const { component, type, drilldown } = setup();
      component.mentionItems = [
        { id: 'grace', label: 'Grace' },
        { id: 'new', label: 'New Agent', children: [{ id: 'pink', label: 'Pink' }, { id: 'green', label: 'Green' }] },
      ];
      type('@gr');
      expect(drilldown().items.map((item: any) => [item.label, item.children?.map((child: any) => child.label)])).toEqual([
        ['Grace', undefined],
        ['New Agent', ['Green']],
      ]);

      type('ee');
      expect(drilldown().items.map((item: any) => item.label)).toEqual(['New Agent']);
      type('x');
      expect(drilldown().items.map((item: any) => item.label)).toEqual(['No matches']);
    });

    it('emits mentionItemSelect with the entry and the entry it was picked under, once the mention was written', () => {
      const { component, textarea, type, drilldown, pick, selects } = setup();
      const pink = { id: 'pink-2', label: 'Pink', mentionLabel: 'Pink 2' };
      const newAgent = { id: 'new', label: 'New Agent', children: [pink] };
      component.mentionItems = [newAgent];
      type('ask @pi');

      const [shownNewAgent] = drilldown().items;
      selects.mockImplementation(() => expect(textarea.value).toBe('ask @Pink 2 '));
      pick(shownNewAgent.children[0], shownNewAgent);

      expect(selects).toHaveBeenCalledWith({ item: pink, parent: newAgent });
    });

    it('gives each new mention a menu of its own, which starts on its first level, but keeps it while the query changes', () => {
      const { component, type, press, textarea } = setup();
      const menuKey = () => findNode(component.render(), node => node?.props?.class?.['chat-agent-mention-menu'])?.props?.key;
      type('@');
      const first = menuKey();
      type('t');
      expect(menuKey()).toBe(first);

      // Closed and opened again before the closed menu ever rendered.
      press('Escape');
      textarea.value = '';
      textarea.setSelectionRange(0, 0);
      type('@');
      expect(menuKey()).not.toBe(first);
    });

    it('forwards the menu keys to the drill-down, leaving the ones it does not use to the input', () => {
      const { type, press, menu } = setup();
      type('@');
      expect(press('ArrowDown').preventDefault).toHaveBeenCalled();
      // A leaf has no children to open: the caret moves instead.
      expect(press('ArrowRight').preventDefault).not.toHaveBeenCalled();
      expect(press('Home').preventDefault).not.toHaveBeenCalled();
      expect(menu.forwarded).toEqual(['ArrowDown', 'ArrowRight']);
    });

    it('writes the mention with a space after it, unless one follows already', () => {
      const { textarea, type, press } = setup();
      type('ask @t to draw');
      textarea.setSelectionRange(6, 6);
      (textarea as any).dispatchEvent();
      press('Enter');
      expect(textarea.value).toBe('ask @Tim to draw');

      textarea.value = '';
      textarea.setSelectionRange(0, 0);
      type('@t,');
      textarea.setSelectionRange(2, 2);
      (textarea as any).dispatchEvent();
      press('Enter');
      expect(textarea.value).toBe('@Tim ,');
    });

    it('draws the written mentions highlighted behind the input, an agent\'s in its colour, until their text is edited', () => {
      const { component, textarea, type, press, pick, drilldown } = setup();
      const highlights = () => findNode(component.render(), (node: any) => node?.props?.class === 'chat-input-highlights-text');
      const marks = () =>
        (highlights()?.children ?? []).flat().filter((node: any) => node?.type === 'mark').map((node: any) => [node.children.flat().join(''), node.props.style?.['--chat-mention-color']]);
      const input = () => findNode(component.render(), (node: any) => node?.type === 'textarea');
      component.mentionItems = [{ id: 'pink', label: 'Pink', color: '#FF6AB5' }, ...items] as any;

      type('ask @pi');
      press('Enter');
      type('to tidy @sh');
      pick(drilldown().items[0]);
      expect(textarea.value).toBe('ask @Pink to tidy @Shape ');
      expect(marks()).toEqual([
        ['@Pink', '#FF6AB5'],
        ['@Shape', undefined],
      ]);
      expect(input().props.class['has-highlights']).toBe(true);

      // Edited, a mention is plain text again; with none left, the input draws its text itself.
      textarea.value = 'ask @Pinky to tidy';
      (component as any).handleInput({ target: textarea });
      expect(highlights()).toBeNull();
      expect(input().props.class['has-highlights']).toBe(false);
    });

    it('forgets the mentions once the text is empty, e.g. after sending', () => {
      const { component, type, press } = setup();
      type('@ti');
      press('Enter');
      expect((component as any).mentions).toHaveLength(1);
      component.onValueChange('');
      expect((component as any).mentions).toEqual([]);
    });

    it('opens no menu for a written mention when the caret comes back to it, e.g. after the box was left', () => {
      const { component, textarea, type, press, options } = setup();
      type('ask @ti');
      press('Enter');
      expect(textarea.value).toBe('ask @Tim ');
      (component as any).handleBlur();
      for (const caret of [8, 9]) {
        textarea.setSelectionRange(caret, caret);
        (component as any).handleFocus();
        (component as any).updateAgentMentionTrigger();
        expect(options()).toEqual([]);
        expect((component as any).isMentionNoticeShown()).toBe(false);
        (component as any).handleBlur();
      }
    });

    it("removes the mentions of a closed chip's entries from the text, each with its space, focused or not", () => {
      const { component, textarea, type, pick, drilldown, removes } = setup();
      const shape = { id: 'object:shape', label: 'Shape', icon: 'shapes', chipId: 'shape' };
      component.mentionItems = [shape] as any;
      const chipRemove = jest.fn();
      Object.defineProperty(component, 'chatChipRemove', { value: { emit: chipRemove } });
      const chip = { id: 'shape', label: 'Shape', objectId: 'shape', source: 'mention' } as any;
      const close = () => (component as any).removeChip(chip, { currentTarget: {} });
      const write = () => {
        type('ask @sh');
        pick(drilldown().items[0]);
        type('and @sh');
        pick(drilldown().items[0]);
        type('now');
      };

      write();
      expect(textarea.value).toBe('ask @Shape and @Shape now');
      close();
      expect(textarea.value).toBe('ask and now');
      expect((component as any).mentions).toEqual([]);
      expect(removes).toHaveBeenCalledWith(shape);
      expect(chipRemove).toHaveBeenCalledWith(chip);

      // In a box that is not focused: the text goes all the same, and the input is not focused for it.
      textarea.value = component.value = '';
      (component as any).mentionsText = '';
      textarea.setSelectionRange(0, 0);
      write();
      (component as any).host.shadowRoot.activeElement = null;
      textarea.focus.mockClear();
      close();
      expect(textarea.value).toBe('ask and now');
      expect(textarea.focus).not.toHaveBeenCalled();

      // A chip no mention stands for leaves the text alone.
      textarea.value = component.value = (component as any).mentionsText = 'plain';
      (component as any).removeChip({ id: 'other', label: 'Other' }, { currentTarget: {} });
      expect(textarea.value).toBe('plain');
    });

    describe('copy and paste', () => {
      /** A clipboard event with its own data, as the browser hands it to the input. */
      const clipboardEvent = (store: Record<string, string> = {}) => ({
        preventDefault: jest.fn(),
        clipboardData: {
          store,
          setData(type: string, value: string) {
            this.store[type] = value;
          },
          getData(type: string) {
            return this.store[type] ?? '';
          },
        },
      });

      it('copies the mentions with the text and pastes them back highlighted, telling of their entries again', () => {
        const { component, textarea, type, press, selects } = setup();
        type('ask @ti');
        press('Enter');
        type('now ');
        expect(textarea.value).toBe('ask @Tim now ');

        textarea.setSelectionRange(0, 9);
        const copy = clipboardEvent();
        (component as any).handleCopy(copy);
        expect(copy.preventDefault).toHaveBeenCalled();
        expect(copy.clipboardData.store['text/plain']).toBe('ask @Tim ');
        expect(JSON.parse(copy.clipboardData.store['application/x-upmade-chat-mentions']).mentions).toEqual([
          expect.objectContaining({ start: 4, end: 8, text: '@Tim', item: items[1] }),
        ]);

        selects.mockClear();
        textarea.setSelectionRange(13, 13);
        const paste = clipboardEvent({ ...copy.clipboardData.store });
        (component as any).handlePaste(paste);
        expect(paste.preventDefault).toHaveBeenCalled();
        expect(textarea.value).toBe('ask @Tim now ask @Tim ');
        expect((component as any).mentions.map((mention: any) => [mention.start, mention.text])).toEqual([
          [4, '@Tim'],
          [17, '@Tim'],
        ]);
        expect(selects).toHaveBeenCalledTimes(1);
        expect(selects).toHaveBeenCalledWith({ item: items[1], parent: null });
      });

      it('cuts the mentions with the text, and pastes them from memory where the clipboard kept only the text', () => {
        const { component, textarea, type, press, selects, removes } = setup();
        type('@sh');
        press('Enter');
        type('here');
        textarea.setSelectionRange(0, 7);
        const cut = clipboardEvent();
        (component as any).handleCut(cut);
        expect(textarea.value).toBe('here');
        expect(removes).toHaveBeenCalledWith(items[2]);

        selects.mockClear();
        textarea.setSelectionRange(4, 4);
        type(' ');
        (component as any).handlePaste(clipboardEvent({ 'text/plain': cut.clipboardData.store['text/plain'] }));
        expect(textarea.value).toBe('here @Shape ');
        expect((component as any).mentions.map((mention: any) => mention.text)).toEqual(['@Shape']);
        expect(selects).toHaveBeenCalledWith({ item: items[2], parent: null });
      });

      it('leaves copying text without mentions, and pasting other text, to the input', () => {
        const { component, textarea, type, press } = setup();
        type('ask @ti');
        press('Enter');
        textarea.setSelectionRange(0, 3);
        const copy = clipboardEvent();
        (component as any).handleCopy(copy);
        expect(copy.preventDefault).not.toHaveBeenCalled();

        const paste = clipboardEvent({ 'text/plain': 'something else' });
        (component as any).handlePaste(paste);
        expect(paste.preventDefault).not.toHaveBeenCalled();
      });
    });

    it('keeps the highlight layer before the input in every render, so the input never moves (which would blur it)', () => {
      const { component, type, press } = setup();
      const container = () => findNode(component.render(), (node: any) => node?.props?.class?.['chat-input-container']);
      const layerAndInput = () => {
        const children = container().children.flat().filter(Boolean);
        const layer = children.find((node: any) => node.props?.class === 'chat-input-highlights');
        return { layer, index: children.indexOf(layer), inputIndex: children.findIndex((node: any) => node.type === 'textarea') };
      };
      const before = layerAndInput();
      expect(before.layer.props.hidden).toBe(true);
      expect(before.layer.props.key).toBe('highlights');

      type('@ti');
      press('Enter');
      const after = layerAndInput();
      expect(after.layer.props.hidden).toBe(false);
      expect([after.index, after.inputIndex]).toEqual([before.index, before.inputIndex]);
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

    it('says so once nothing matches, as a disabled row that takes no keys but Escape, and stays closed without mentions', () => {
      const { component, type, options, queries, press, drilldown, menu } = setup();
      type('@zz');
      expect(options()).toEqual([['No matches', true]]);
      expect(drilldown().items[0].isDisabled).toBe(true);
      // Enter and the arrows are the input's: nothing is forwarded to the menu.
      press('ArrowDown');
      expect(menu.forwarded).toEqual([]);
      press('Escape');
      expect(options()).toEqual([]);

      component.agentMentionsEnabled = false;
      (component as any).onAgentMentionsEnabledChange();
      expect(queries).toHaveBeenLastCalledWith(null);
      type(' @');
      expect(options()).toEqual([]);
    });

    it('says there is nothing to mention while it offers nothing, in the terms given', () => {
      const { component, type, options } = setup();
      component.mentionItems = [];
      type('@');
      expect(options()).toEqual([['Nothing on the board to mention', true]]);
      component.terms = { 'chatBox.mention.empty': 'Nichts zum Erwähnen' };
      expect(options()).toEqual([['Nichts zum Erwähnen', true]]);
    });

    it('dims the agents row while it is open, as the "+" menu does', () => {
      const { component, type, press } = setup();
      component.agentMentionItems = [{ id: 'pink', label: 'Pink' }];
      const row = () => findNode(component.render(), (node: any) => node?.props?.class?.['chat-agents-row']);
      expect(row().props.class['is-menu-open']).toBe(false);
      type('@');
      expect(row().props.class['is-menu-open']).toBe(true);
      press('Escape');
      expect(row().props.class['is-menu-open']).toBe(false);
    });

    it("shows an agent's face, as the agents row does, and other entries' icons", () => {
      const { component, type, drilldown } = setup();
      component.mentionItems = [{ id: 'pink', label: 'Pink', icon: 'bot', color: '#FF6AB5', shape: 'squircle' }, items[2]] as any;
      type('@');
      const [agent, shape] = drilldown().items;
      expect(agent.icon).toBeUndefined();
      expect(agent.iconSrc).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
      const svg = decodeURIComponent(agent.iconSrc.split(',')[1]);
      expect(svg).toContain('fill="#FF6AB5"');
      expect(svg).not.toContain('<ellipse');
      expect([shape.icon, shape.iconSrc]).toEqual(['shapes', undefined]);
    });

    it('lists its entries in rows as short as the "+" menu\'s', () => {
      const { type, drilldown } = setup();
      type('@');
      expect(drilldown().style['--upmade-menu-item-height']).toBe('var(--upmade-chat-box-menu-item-height, 32px)');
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

  });
});

