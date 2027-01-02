import { WidgetPeer, useSameRealmClone } from '../../__fixtures__/widget-board';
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

    it('ends a move when the widget loses its page', async () => {
      peer.core.selectObjects([object]);
      await input({ type: 'move', phase: 'start', screenX: 500, screenY: 500 });
      expect(peer.core.store.state.isDragging).toBe(true);
      object.unmount();
      expect(peer.core.store.state.isDragging).toBe(false);
    });
  });

  describe('focus', () => {
    let root: { activeElement: unknown };
    let used: UpmadeWidgetObject;
    let other: UpmadeWidgetObject;
    let pages: WidgetPage[];

    const focusIframe = ({ iframe }: WidgetPage): void => {
      iframe.blur = () => (root.activeElement = null);
      iframe.focus = () => (root.activeElement = iframe);
      iframe.focus();
    };

    beforeEach(async () => {
      root = { activeElement: null };
      peer.engine.host = { shadowRoot: root };
      [used, other] = [peer.add(), peer.add()];
      pages = [await WidgetPage.openReady(used), await WidgetPage.openReady(other)];
      peer.core.widgetManager.connect();
    });

    it('gives the focus back to the element a widget took it from', () => {
      const element = document.createElement('input');
      element.focus = jest.fn();
      window.dispatchEvent(Object.assign(new Event('focusout'), { composedPath: () => [element] }));
      focusIframe(pages[1]);
      window.dispatchEvent(new Event('blur'));
      jest.advanceTimersByTime(1);

      expect(root.activeElement).toBeNull();
      expect(element.focus).toHaveBeenCalledTimes(1);
    });

    it('gives the focus back to the selected widget another one took it from', () => {
      peer.core.selectObjects([used]);
      focusIframe(pages[0]);
      window.dispatchEvent(new Event('blur'));
      jest.advanceTimersByTime(1);
      expect(root.activeElement).toBe(pages[0].iframe);

      focusIframe(pages[1]);
      jest.advanceTimersByTime(100);
      expect(root.activeElement).toBe(pages[0].iframe);
    });

    it('stops a widget that keeps taking the focus', () => {
      for (let count = 0; count <= 10; count++) {
        focusIframe(pages[1]);
        window.dispatchEvent(new Event('blur'));
        jest.advanceTimersByTime(1);
      }

      expect(other.session.state).toBe('failed');
      expect(logged.mock.calls[0][0]).toContain('focus');
    });
  });
});
