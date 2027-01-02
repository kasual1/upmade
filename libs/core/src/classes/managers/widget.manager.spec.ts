import * as Y from 'yjs';
import { WidgetPeer, sync, useSameRealmClone } from '../../__fixtures__/widget-board';
import { WidgetPage, settle } from '../../__fixtures__/widget-page';
import type { UpmadeWidgetObject } from '../objects/widget-object.class';

describe('UpmadeWidgetManager', () => {
  let peer: WidgetPeer;
  let restoreClone: () => void;
  let logged: jest.SpyInstance;

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    restoreClone = useSameRealmClone();
    logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    peer = await WidgetPeer.create();
    peer.core.store.state.isReady = true;
  });

  afterEach(() => {
    peer.core.widgetManager.disconnect();
    peer.close();
    restoreClone();
    logged.mockRestore();
    jest.useRealTimers();
  });

  it('closes the widgets of a board that is no longer open', async () => {
    const object = peer.add();
    const page = await WidgetPage.openReady(object);
    const { session } = object;

    await peer.open();
    peer.core.widgetManager.update();
    expect(page.port!.isClosed).toBe(true);
    expect(session.state).toBe('idle');
  });

  it('knows whether there are widgets', () => {
    expect(peer.core.widgetManager.hasWidgets).toBe(false);
    const object = peer.add();
    expect(peer.core.widgetManager.hasWidgets).toBe(true);
    peer.core.removeObject(object);
    expect(peer.core.widgetManager.hasWidgets).toBe(false);
  });

  it('lets only the one selected widget be used', () => {
    const { widgetManager } = peer.core;
    const [first, second] = [peer.add(), peer.add()];
    expect(widgetManager.isActive(first)).toBe(false);

    peer.core.selectObjects([first]);
    expect(widgetManager.isActive(first)).toBe(true);
    expect(widgetManager.isActive(second)).toBe(false);

    peer.core.selectObjects([first, second]);
    expect(widgetManager.isActive(first)).toBe(false);

    peer.core.selectObjects([first]);
    peer.core.store.state.isEnabled = false;
    expect(widgetManager.isActive(first)).toBe(false);
  });

  it('follows the selection when undo and redo change it', () => {
    const { widgetManager } = peer.core;
    const { id } = peer.add();
    const getState = () => {
      const widget = peer.widget(id)!;
      return { isActive: widgetManager.isActive(widget), isInteractive: widget.isInteractive };
    };
    peer.core.selectObjects([peer.widget(id)!]);
    expect(getState()).toEqual({ isActive: true, isInteractive: true });

    peer.core.undo();
    expect(peer.core.store.selectionGroup).toBeNull();
    expect(getState()).toEqual({ isActive: false, isInteractive: false });

    peer.core.redo();
    expect(getState()).toEqual({ isActive: true, isInteractive: true });
  });

  it('lets the last of several selected widgets be used once a colleague has deleted the others', () => {
    const [first, second] = [peer.add(), peer.add()];
    peer.core.selectObjects([first, second]);

    const colleague = new Y.Doc();
    sync(peer, { doc: colleague });
    colleague.transact(() => ['objects', 'widgetData'].forEach(name => colleague.getMap(name).delete(first.id)));
    sync({ doc: colleague }, peer);

    expect(peer.widget(first.id)).toBeUndefined();
    expect(peer.core.widgetManager.isActive(peer.widget(second.id)!)).toBe(true);
  });

  it('keeps the theme for widgets until it changes', () => {
    const { widgetManager, themeManager } = peer.core;
    const light = widgetManager.theme;
    expect(widgetManager.theme).toBe(light);

    themeManager.setTheme('dark');
    expect(widgetManager.theme).toMatchObject({ name: 'dark', isDark: true });
  });

  describe('input', () => {
    let object: UpmadeWidgetObject;
    let page: WidgetPage;
    let events: any[];
    let focused: unknown;

    const input = async (params: Record<string, unknown>): Promise<void> => {
      page.notify('upmade/input', params);
      await settle();
    };

    beforeEach(async () => {
      class FakeEvent {
        constructor(
          readonly type: string,
          init: Record<string, unknown>,
        ) {
          Object.assign(this, init);
        }
      }
      Object.assign(globalThis, { WheelEvent: FakeEvent, MouseEvent: FakeEvent });
      object = peer.add({ width: 300, height: 200 });
      page = await WidgetPage.openReady(object);
      events = [];
      page.iframe.dispatchEvent = (event: any) => !!events.push(event);
      page.iframe.getBoundingClientRect = () => ({ left: 100, top: 50, width: 600, height: 400 }) as DOMRect;
      Object.defineProperties(page.iframe, { offsetWidth: { value: 300 }, offsetHeight: { value: 200 } });
      peer.core.store.state.host = { getBoundingClientRect: () => ({ left: 0, top: 0 }) } as HTMLElement;
      focused = page.iframe;
      Object.defineProperty(document, 'activeElement', { configurable: true, get: () => focused });
    });

    afterEach(() => {
      delete (document as { activeElement?: unknown }).activeElement;
      delete (globalThis as { WheelEvent?: unknown }).WheelEvent;
    });

    it('ignores a widget that is not the selected one', async () => {
      await page.request('upmade/data/update', { patches: [{ title: 'A' }] });
      const { translateX } = object;
      await input({ type: 'undo' });
      page.notify('upmade/history', { action: 'undo' });
      await input({ type: 'pan', deltaX: 5, deltaY: 5 });
      await input({ type: 'menu', x: 1, y: 1 });
      await input({ type: 'move', phase: 'start', screenX: 0, screenY: 0 });
      await input({ type: 'move', phase: 'move', screenX: 90, screenY: 0 });

      expect(object.data).toMatchObject({ title: 'A' });
      expect(object.translateX).toBe(translateX);
      expect(events).toEqual([]);
    });

    it('undoes, redoes and leaves while the widget has the keyboard', async () => {
      peer.core.selectObjects([object]);
      await page.request('upmade/data/update', { patches: [{ title: 'A' }] });
      await input({ type: 'undo' });
      expect(object.data).toMatchObject({ title: 'To do' });
      page.notify('upmade/history', { action: 'redo' });
      await settle();
      expect(object.data).toMatchObject({ title: 'A' });

      focused = null;
      await input({ type: 'undo' });
      await input({ type: 'leave' });
      expect(object.data).toMatchObject({ title: 'A' });
      expect(peer.core.store.selectionGroup).toBeDefined();

      focused = page.iframe;
      await input({ type: 'leave' });
      expect(peer.core.store.selectionGroup?.objectIds ?? []).toEqual([]);
      expect(object.isInteractive).toBe(false);
    });

    it('turns gestures into events where they happened, also while zoomed', async () => {
      peer.core.selectObjects([object]);
      await input({ type: 'zoom', x: 30, y: 20, deltaY: 5 });
      await input({ type: 'pan', deltaX: 1e9, deltaY: NaN });
      await input({ type: 'menu', x: 30, y: 9_999 });

      expect(events).toMatchObject([
        { type: 'wheel', ctrlKey: true, deltaX: 0, deltaY: 5, clientX: 160, clientY: 90, bubbles: true, composed: true },
        { type: 'wheel', ctrlKey: false, deltaX: 2_000, deltaY: 0 },
        { type: 'contextmenu', button: 2, clientX: 160, clientY: 450 },
      ]);
    });

    it('closes the open menus when the person clicks in the widget', () => {
      const hideContextMenu = jest.spyOn(peer.engine, 'hideContextMenu').mockReturnValue(undefined);
      const dismissed = jest.fn();
      window.addEventListener('upmade-dismiss-menus', dismissed);
      document.addEventListener('upmadeTooltipCloseAll', dismissed);
      const press = (): boolean => window.dispatchEvent(Object.assign(new Event('message'), { data: { type: 'upmade-widget-press', token: page.token }, ports: [] }));
      const { state } = peer.core.store;
      Object.assign(state, { isContextMenuVisible: true, isEnabled: false });
      press();
      expect(hideContextMenu).not.toHaveBeenCalled();

      peer.core.selectObjects([object]);
      press();
      expect(hideContextMenu).toHaveBeenCalledTimes(1);
      expect(dismissed).toHaveBeenCalledTimes(2);

      state.isContextMenuVisible = false;
      press();
      expect(hideContextMenu).toHaveBeenCalledTimes(1);
      window.removeEventListener('upmade-dismiss-menus', dismissed);
      document.removeEventListener('upmadeTooltipCloseAll', dismissed);
    });

    it('moves the widget by the distance the pointer moves on the screen', async () => {
      peer.core.selectObjects([object]);
      const { translateX, translateY } = object;
      const scale = peer.core.store.state.scale;
      await input({ type: 'move', phase: 'start', screenX: 500, screenY: 500 });
      await input({ type: 'move', phase: 'move', screenX: 'x', screenY: 500 });
      await input({ type: 'move', phase: 'move', screenX: 540, screenY: 510 });
      await input({ type: 'move', phase: 'end', screenX: 540, screenY: 510 });
      await input({ type: 'move', phase: 'move', screenX: 900, screenY: 900 });

      expect(peer.widget(object.id)).toMatchObject({ translateX: translateX + 40 / scale, translateY: translateY + 10 / scale });
      expect(peer.core.store.state.isDragging).toBe(false);
    });

    it('ends a move when the person no longer uses the widget', async () => {
      peer.core.selectObjects([object]);
      await input({ type: 'move', phase: 'start', screenX: 500, screenY: 500 });
      peer.core.widgetManager.update();
      expect(peer.core.store.state.isDragging).toBe(true);
      peer.core.clearSelection();
      peer.core.widgetManager.update();
      expect(peer.core.store.state.isDragging).toBe(false);
    });

    it('ends a move when the widget loses its page', async () => {
      peer.core.selectObjects([object]);
      await input({ type: 'move', phase: 'start', screenX: 500, screenY: 500 });
      expect(peer.core.store.state.isDragging).toBe(true);
      object.unmount();
      expect(peer.core.store.state.isDragging).toBe(false);
    });
  });

  describe('focus', () => {
    let used: UpmadeWidgetObject;
    let other: UpmadeWidgetObject;
    let pages: WidgetPage[];
    /** What has the keyboard: an element of the page, or an iframe for the page in it. */
    let focused: Element;
    /** The iframe the browser names instead, because `focus()` was called on it. */
    let pinned: Element | null;

    const setFocus = (element: Element): void => {
      const before = focused;
      focused = element;
      if (before.tagName !== 'IFRAME' && before !== document.body) {
        window.dispatchEvent(Object.assign(new Event('focusout'), { composedPath: () => [before] }));
      }
      if (element.tagName !== 'IFRAME') {
        pinned = null;
        window.dispatchEvent(Object.assign(new Event('focusin'), { composedPath: () => [element] }));
      } else if (before.tagName !== 'IFRAME') {
        window.dispatchEvent(new Event('blur'));
      }
    };
    const prepareIframe = (iframe: HTMLIFrameElement): void => {
      iframe.contentWindow!.focus = () => setFocus(iframe);
      jest.spyOn(iframe, 'matches').mockImplementation(selector => selector === ':focus-within' && pinned === iframe);
      iframe.blur = () => {
        pinned = pinned === iframe ? null : pinned;
        focused = focused === iframe ? document.body : focused;
      };
    };
    const createField = (): HTMLElement => {
      const field = document.createElement('input');
      field.focus = () => setFocus(field);
      return field;
    };
    const report = ({ token }: WidgetPage, hasFocus: boolean): void => {
      window.dispatchEvent(Object.assign(new Event('message'), { data: { type: 'upmade-widget-focus', token, hasFocus }, ports: [] }));
    };
    const wait = (time = 1): unknown => jest.advanceTimersByTime(time);

    beforeEach(async () => {
      [focused, pinned] = [document.body, null];
      Object.defineProperty(document, 'activeElement', { get: () => pinned ?? focused, configurable: true });
      [used, other] = [peer.add(), peer.add()];
      pages = [await WidgetPage.openReady(used), await WidgetPage.openReady(other)];
      pages.forEach(({ iframe }) => prepareIframe(iframe));
      peer.core.widgetManager.connect();
      wait();
    });

    it('gives the focus back to the element a widget took it from', () => {
      const field = createField();
      field.focus();
      wait();
      setFocus(pages[1].iframe);
      wait();
      expect(focused).toBe(field);
    });

    it('gives the focus back to the selected widget another one took it from, and to its element', () => {
      peer.core.selectObjects([used]);
      setFocus(pages[0].iframe);
      report(pages[0], true);
      setFocus(pages[1].iframe);
      wait(100);
      expect(focused).toBe(pages[0].iframe);
      expect(pages[0].windowMessages.at(-1)).toEqual({ type: 'upmade-widget-focus', isReturned: true });

      setFocus(pages[1].iframe);
      report(pages[1], true);
      expect(focused).toBe(pages[0].iframe);

      setFocus(pages[1].iframe);
      report(pages[0], false);
      expect(focused).toBe(pages[0].iframe);
      expect(other.session.state).toBe('ready');
    });

    it('gives the focus back to an iframe of the app', () => {
      const { iframe } = new WidgetPage();
      prepareIframe(iframe);
      setFocus(iframe);
      wait(100);
      setFocus(pages[1].iframe);
      wait(100);
      expect(focused).toBe(iframe);
    });

    it('asks the widgets while the browser names an iframe that may have lost the focus', () => {
      const { iframe } = new WidgetPage();
      prepareIframe(iframe);
      setFocus(iframe);
      pinned = iframe;
      wait(100);
      focused = pages[1].iframe;
      pages[1].windowMessages.length = 0;
      wait(100);
      expect(pages[1].windowMessages).toEqual([{ type: 'upmade-widget-focus' }]);

      report(pages[1], true);
      expect(focused).toBe(iframe);
      expect(pinned).toBeNull();
    });

    it('gives the focus back to the selected widget also if the browser names it all the time', () => {
      peer.core.selectObjects([used]);
      setFocus(pages[0].iframe);
      report(pages[0], true);
      pinned = pages[0].iframe;
      setFocus(pages[1].iframe);
      pages[1].windowMessages.length = 0;
      report(pages[0], false);
      expect(pages[1].windowMessages).toEqual([{ type: 'upmade-widget-focus' }]);
      report(pages[1], true);
      expect(focused).toBe(pages[0].iframe);
    });

    it('lets the person go from the selected widget to something else', () => {
      const { iframe } = new WidgetPage();
      prepareIframe(iframe);
      for (const element of [createField(), iframe]) {
        peer.core.selectObjects([used]);
        setFocus(pages[0].iframe);
        report(pages[0], true);
        pinned = pages[0].iframe;
        setFocus(element);
        report(pages[0], false);
        wait(1_000);
        expect(focused).toBe(element);
      }
    });

    it('does not count it as taken when the person stops using a widget', () => {
      for (let count = 0; count <= 20; count++) {
        peer.core.selectObjects([other]);
        setFocus(pages[1].iframe);
        report(pages[1], true);
        peer.core.clearSelection();
        focused = pages[1].iframe;
        wait(100);
        expect(focused).toBe(document.body);
      }
      expect(other.session.state).toBe('ready');
    });

    it('does not count it as taken when a widget closes a dialog because the person leaves it', () => {
      const field = createField();
      for (let count = 0; count <= 20; count++) {
        peer.core.selectObjects([other]);
        peer.core.widgetManager.update();
        peer.core.clearSelection();
        field.focus();
        setFocus(pages[1].iframe);
        report(pages[1], true);
        expect(focused).toBe(field);
        peer.core.widgetManager.update();
        setFocus(pages[1].iframe);
        wait(1_000);
        expect(focused).toBe(field);
      }
      expect(other.session.state).toBe('ready');
    });

    it('leaves the focus to the selected widget while the board is disabled, for example by an open menu', () => {
      peer.core.selectObjects([other]);
      peer.core.store.state.isEnabled = false;
      createField().focus();
      setFocus(pages[1].iframe);
      wait(100);
      expect(focused).toBe(pages[1].iframe);
    });

    it('listens to the keys of the selected widget also if the browser names another iframe', async () => {
      const { iframe } = new WidgetPage();
      prepareIframe(iframe);
      peer.core.selectObjects([used]);
      setFocus(iframe);
      pinned = iframe;
      wait(100);
      pages[0].notify('upmade/input', { type: 'leave' });
      await settle();
      expect(peer.core.store.selectionGroup).not.toBeNull();

      setFocus(pages[0].iframe);
      report(pages[0], true);
      pages[0].notify('upmade/input', { type: 'leave' });
      await settle();
      expect(peer.core.store.selectionGroup).toBeNull();
    });

    it('stops a widget that keeps taking the focus', () => {
      for (let count = 0; count <= 10; count++) {
        expect(other.session.state).toBe('ready');
        setFocus(pages[1].iframe);
        wait(10_000);
      }

      expect(other.session.state).toBe('failed');
      expect(logged.mock.calls[0][0]).toContain('focus');
    });

    it('is only watched while there are widgets', () => {
      const count = jest.getTimerCount();
      peer.core.widgetManager.disconnect();
      expect(jest.getTimerCount()).toBe(count - 1);
      peer.core.widgetManager.connect();
      expect(jest.getTimerCount()).toBe(count - 1);
    });
  });
});
