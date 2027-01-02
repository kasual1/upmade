import { createContext, runInContext } from 'node:vm';
import { createWidgetBootstrapScript } from './widget-bootstrap.script';

type Listener = (event: any) => void;

class FakeElement {
  isContentEditable = false;
  attributes: Record<string, string> = {};
  readonly scrollIntoView = jest.fn();
  readonly focus = jest.fn();
  constructor(
    readonly name: string,
    readonly style: Record<string, string> = {},
    sizes: Partial<Record<'scrollTop' | 'scrollHeight' | 'clientHeight' | 'scrollLeft' | 'scrollWidth' | 'clientWidth', number>> = {},
  ) {
    Object.assign(this, { scrollTop: 0, scrollHeight: 0, clientHeight: 0, scrollLeft: 0, scrollWidth: 0, clientWidth: 0 }, sizes);
  }
  hasAttribute(name: string): boolean {
    return name in this.attributes;
  }
  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }
  matches(selector: string): boolean {
    if (selector === 'a[href], area[href]') {
      return 'href' in this.attributes;
    }
    return selector.startsWith('textarea') ? this.name === 'input' : selector.startsWith('a[href]') ? ['input', 'button'].includes(this.name) : this.name === 'handle';
  }
}

/** Runs the start script in a window that has just what the script uses. */
class FakeWindow {
  readonly sent: any[] = [];
  readonly posted: any[][] = [];
  readonly listeners: { type: string; listener: Listener; isCapture: boolean }[] = [];
  readonly root = new FakeElement('html', { overflowX: 'visible', overflowY: 'visible' });
  readonly body = new FakeElement('body', { overflowX: 'visible', overflowY: 'visible' });
  readonly places: Record<string, FakeElement> = {};
  readonly warn = jest.fn();
  readonly parent = { postMessage: (...args: any[]) => this.posted.push(args) };
  readonly global: Record<PropertyKey, any>;
  hasHandle = false;
  hasFocus = false;
  time = 0;
  readonly document: Record<string, unknown>;
  readonly window: unknown;

  constructor() {
    const isCapture = (options: any): boolean => options === true || options?.capture === true;
    const port1 = { postMessage: (json: string) => this.sent.push(JSON.parse(json)) };
    this.document = {
      documentElement: this.root,
      body: this.body,
      activeElement: this.body,
      querySelector: () => (this.hasHandle ? {} : null),
      getElementById: (id: string) => this.places[id] ?? null,
      hasFocus: () => this.hasFocus,
    };
    this.global = createContext({
      Element: FakeElement,
      MessageChannel: class {
        port1 = port1;
        port2 = 'port2';
      },
      RTCPeerConnection: class {},
      webkitRTCPeerConnection: class {},
      RTCDataChannel: class {},
      parent: this.parent,
      innerHeight: 400,
      document: this.document,
      Document: class {
        open(): void {}
        write(): void {}
        writeln(): void {}
      },
      console: { warn: this.warn },
      setTimeout,
      getComputedStyle: (element: FakeElement) => element.style,
      addEventListener: (type: string, listener: Listener, options?: unknown) => {
        if (!this.listeners.some(entry => entry.type === type && entry.listener === listener)) {
          this.listeners.push({ type, listener, isCapture: isCapture(options) });
        }
      },
      removeEventListener: (type: string, listener: Listener) => {
        const index = this.listeners.findIndex(entry => entry.type === type && entry.listener === listener);
        if (index !== -1) this.listeners.splice(index, 1);
      },
    });
    this.window = runInContext('globalThis.window = globalThis', this.global);
    runInContext(createWidgetBootstrapScript('abc'), this.global);
  }

  /** Dispatches a message of the board. */
  receive(data: Record<string, unknown>): void {
    this.dispatch('message', { source: this.parent, data });
  }

  /** Dispatches an event to the script, and to `widget` as if it was a listener of the widget on the window. */
  dispatch(type: string, init: Record<string, unknown> = {}, path: FakeElement[] = []): any {
    const event = {
      type,
      timeStamp: (this.time += 1_000),
      defaultPrevented: false,
      composedPath: () => [...path, this.body, this.root, this.global],
      preventDefault: () => (event.defaultPrevented = true),
      stopImmediatePropagation: () => undefined,
      ...init,
    };
    this.listeners.filter(entry => entry.type === type && entry.isCapture).forEach(({ listener }) => listener(event));
    this.listeners.filter(entry => entry.type === type && !entry.isCapture).forEach(({ listener }) => listener(event));
    return event;
  }

  get inputs(): any[] {
    return this.sent.filter(({ method }) => method === 'upmade/input').map(({ params }) => params);
  }
}

describe('widget start script', () => {
  let page: FakeWindow;

  beforeEach(() => {
    page = new FakeWindow();
  });

  it('removes what the page policy does not cover, and hands its port over', () => {
    expect(['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel'].filter(name => name in page.global)).toEqual([]);
    expect(page.posted).toEqual([[{ type: 'upmade-widget-port', protocolVersion: 1, token: 'abc' }, '*', ['port2']]]);
    expect(page.global[Symbol.for('upmade.widget.port')]).toBeDefined();
    expect(Object.getOwnPropertyNames(page.global.Document.prototype)).toEqual(['constructor']);
  });

  it('tells only the board that the page is still there', () => {
    page.dispatch('message', { source: {}, data: { type: 'upmade-widget-check', check: '1' } });
    expect(page.sent).toEqual([]);
    page.receive({ type: 'upmade-widget-check', check: '2' });
    expect(page.sent).toEqual([{ jsonrpc: '2.0', method: 'upmade/loaded', params: { check: '2' } }]);
  });

  it.each(['message', 'focus', 'blur', 'pagehide'])('hears "%s" before the widget can stop it', type => {
    expect(page.listeners.find(listener => listener.type === type)?.isCapture).toBe(true);
  });

  it('tells the board when another page replaces this one, but not when the browser only keeps it', () => {
    page.posted.length = 0;
    page.dispatch('pagehide', { persisted: true });
    expect(page.posted).toEqual([]);
    page.dispatch('pagehide', { persisted: false });
    expect(page.posted).toEqual([[{ type: 'upmade-widget-unload', token: 'abc' }, '*']]);
  });

  describe('keyboard focus', () => {
    const reports = (): boolean[] => page.posted.filter(([{ type }]) => type === 'upmade-widget-focus').map(([{ hasFocus }]) => hasFocus);
    const setFocus = (hasFocus: boolean, field?: FakeElement): void => {
      page.hasFocus = hasFocus;
      page.document.activeElement = page.body;
      if (!hasFocus && field) {
        page.dispatch('focusout', { target: field }, [field]);
      }
      page.dispatch(hasFocus ? 'focus' : 'blur', { target: page.window });
    };

    beforeEach(() => {
      jest.useFakeTimers();
      page = new FakeWindow();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('is reported when it changes and when the board asks, also if the widget replaces functions', () => {
      page.document.hasFocus = () => false;
      setFocus(true);
      page.dispatch('focus', { target: new FakeElement('input') });
      expect(reports()).toEqual([true]);
      setFocus(false);
      expect(reports()).toEqual([true, false]);

      page.receive({ type: 'upmade-widget-focus' });
      expect(reports()).toEqual([true, false]);
      page.hasFocus = true;
      page.receive({ type: 'upmade-widget-focus' });
      expect(reports()).toEqual([true, false, true]);
      expect(page.posted.at(-1)).toEqual([{ type: 'upmade-widget-focus', token: 'abc', hasFocus: true }, '*']);
    });

    it('goes back to the element that had it when the window lost it', () => {
      const field = new FakeElement('input');
      setFocus(true);
      setFocus(false, field);
      jest.runAllTimers();
      page.hasFocus = true;
      page.receive({ type: 'upmade-widget-focus' });
      expect(field.focus).not.toHaveBeenCalled();
      page.receive({ type: 'upmade-widget-focus', isReturned: true });
      expect(field.focus).toHaveBeenCalledTimes(1);

      page.document.activeElement = field;
      page.receive({ type: 'upmade-widget-focus', isReturned: true });
      expect(field.focus).toHaveBeenCalledTimes(1);
    });

    it('does not go back to an element the person has left before', () => {
      const field = new FakeElement('input');
      setFocus(true);
      page.dispatch('focusout', { target: field }, [field]);
      jest.runAllTimers();
      setFocus(false);
      page.receive({ type: 'upmade-widget-focus', isReturned: true });
      expect(field.focus).not.toHaveBeenCalled();
    });
  });

  describe('links', () => {
    const click = (attributes: Record<string, string>, init: Record<string, unknown> = {}): any => {
      const link = Object.assign(new FakeElement('a'), { attributes });
      return page.dispatch('click', init, [new FakeElement('span'), link]);
    };

    it('scroll to a place in the page', () => {
      page.places['kapitel ü'] = new FakeElement('h2');
      expect(click({ href: '#kapitel%20%C3%BC' }).defaultPrevented).toBe(true);
      expect(page.places['kapitel ü'].scrollIntoView).toHaveBeenCalledTimes(1);
      click({ href: '#' });
      click({ href: '#top' });
      expect(page.root.scrollIntoView).toHaveBeenCalledTimes(2);
      expect(click({ href: '#nowhere' }).defaultPrevented).toBe(true);
      expect(page.warn).not.toHaveBeenCalled();
    });

    it.each(['https://example.com', '/about', ''])('do not replace the widget with "%s", and the console says why', href => {
      expect(click({ href }).defaultPrevented).toBe(true);
      expect(click({ href, target: '_self' }).defaultPrevented).toBe(true);
      expect(page.warn.mock.calls[0][0]).toContain(`"${href}"`);
    });

    it('belong to the widget if it handles them or if they open no page here', () => {
      click({ href: '#x' }, { defaultPrevented: true });
      expect(click({ href: 'javascript:void 0' }).defaultPrevented).toBe(false);
      expect(click({ href: 'mailto:me@example.com' }).defaultPrevented).toBe(false);
      expect(click({ href: 'https://example.com', target: '_blank' }).defaultPrevented).toBe(false);
      expect(click({ href: 'blob:x', download: 'x.txt' }).defaultPrevented).toBe(false);
      expect(page.dispatch('click', {}, [new FakeElement('button')]).defaultPrevented).toBe(false);
      expect(page.warn).not.toHaveBeenCalled();
    });
  });

  it('sends Escape, undo and redo', () => {
    page.dispatch('keydown', { key: 'Escape' });
    page.dispatch('keydown', { key: 'z', ctrlKey: true });
    page.dispatch('keydown', { key: 'Z', metaKey: true, shiftKey: true });
    const redo = page.dispatch('keydown', { key: 'y', ctrlKey: true });
    page.dispatch('keydown', { key: 'z' });

    expect(page.inputs).toEqual([{ type: 'leave' }, { type: 'undo' }, { type: 'redo' }, { type: 'redo' }]);
    expect(redo.defaultPrevented).toBe(true);
  });

  it('leaves the keys to text fields, to the widget and to input methods', () => {
    page.dispatch('keydown', { key: 'z', ctrlKey: true }, [new FakeElement('input')]);
    page.dispatch('keydown', { key: 'Escape', defaultPrevented: true });
    page.dispatch('keydown', { key: 'Escape', isComposing: true });
    page.dispatch('keydown', { key: 'Escape', keyCode: 229 });
    expect(page.inputs).toEqual([]);

    page.dispatch('keydown', { key: 'Escape' }, [new FakeElement('input')]);
    expect(page.inputs).toEqual([{ type: 'leave' }]);
  });

  it('zooms with Ctrl, whatever is under the pointer', () => {
    const list = new FakeElement('div', { overflowY: 'auto' }, { scrollHeight: 300, clientHeight: 100 });
    const event = page.dispatch('wheel', { ctrlKey: true, clientX: 5, clientY: 6, deltaY: 3, deltaMode: 1 }, [list]);

    expect(page.inputs).toEqual([{ type: 'zoom', x: 5, y: 6, deltaY: 48 }]);
    expect(event.defaultPrevented).toBe(true);
  });

  describe('with two fingers', () => {
    const finger = (x: number, y: number, screen = { x, y }) => ({ clientX: x, clientY: y, screenX: screen.x, screenY: screen.y });
    const zoomOf = ({ deltaY }: any) => Math.exp(-deltaY / 50);

    it('zooms around the point between them as far as they move on the screen', () => {
      page.dispatch('touchstart', { touches: [finger(0, 0)] });
      page.dispatch('touchmove', { touches: [finger(0, 20)] });
      page.dispatch('touchstart', { touches: [finger(0, 0), finger(100, 40, { x: 100, y: 0 })] });
      expect(page.inputs).toEqual([]);

      page.dispatch('touchmove', { touches: [finger(0, 0), finger(100, 40, { x: 120, y: 0 })] });
      page.dispatch('touchmove', { touches: [finger(0, 0), finger(100, 40, { x: 120, y: 0 })] });
      page.dispatch('touchmove', { touches: [finger(0, 0), finger(100, 40, { x: 60, y: 0 })] });
      expect(page.inputs).toEqual([
        { type: 'zoom', x: 50, y: 20, deltaY: expect.any(Number) },
        { type: 'zoom', x: 50, y: 20, deltaY: expect.any(Number) },
      ]);
      expect(page.inputs.map(zoomOf)).toEqual([expect.closeTo(1.2), expect.closeTo(0.5)]);
    });

    it('leaves the gesture to a widget that takes it', () => {
      page.dispatch('touchstart', { touches: [finger(0, 0), finger(100, 0)] });
      page.dispatch('touchmove', { touches: [finger(0, 0), finger(120, 0)], defaultPrevented: true });
      expect(page.inputs).toEqual([]);
    });

    it('stops moving the widget', () => {
      const start = { pointerId: 1, button: 0, isPrimary: true, screenX: 0, screenY: 0 };
      page.dispatch('pointerdown', start, [new FakeElement('handle')]);
      page.dispatch('touchstart', { touches: [finger(0, 0), finger(100, 0)] });
      page.dispatch('pointermove', { ...start, screenX: 50 });
      expect(page.inputs.map(({ type, phase }) => `${type} ${phase}`)).toEqual(['move start', 'move end']);
    });
  });

  it('decides once per gesture whether it pans the board or scrolls the page', () => {
    const list = Object.assign(new FakeElement('div', { overflowX: 'hidden', overflowY: 'auto' }, { scrollHeight: 300, clientHeight: 100 }));
    const scroll = (deltaY: number, timeStamp: number): any => page.dispatch('wheel', { deltaX: 0, deltaY, deltaMode: 0, timeStamp }, [list]);

    scroll(10, 1_000);
    Object.assign(list, { scrollTop: 200 });
    scroll(10, 1_100);
    expect(page.inputs).toEqual([]);

    scroll(10, 2_000);
    Object.assign(list, { scrollTop: 100 });
    scroll(10, 2_100);
    expect(page.inputs).toEqual([
      { type: 'pan', deltaX: 0, deltaY: 10 },
      { type: 'pan', deltaX: 0, deltaY: 10 },
    ]);
  });

  it('knows that a page scrolls with the overflow of its body', () => {
    Object.assign(page.root, { scrollHeight: 300, clientHeight: 100 });
    page.dispatch('wheel', { deltaX: 0, deltaY: 10, deltaMode: 0 });
    expect(page.inputs).toEqual([]);

    page.body.style.overflowY = 'hidden';
    page.dispatch('wheel', { deltaX: 0, deltaY: 10, deltaMode: 0 });
    expect(page.inputs).toEqual([{ type: 'pan', deltaX: 0, deltaY: 10 }]);
  });

  it('sends the menu, unless the widget has its own', () => {
    page.dispatch('contextmenu', { clientX: 1, clientY: 2 });
    page.dispatch('contextmenu', { clientX: 1, clientY: 2, defaultPrevented: true });

    expect(page.inputs).toEqual([{ type: 'menu', x: 1, y: 2 }]);
  });

  it('leaves text fields the menu of the browser', () => {
    const event = page.dispatch('contextmenu', { clientX: 1, clientY: 2 }, [new FakeElement('input')]);

    expect(page.inputs).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('tells the board to close its menus, unless the next one is its own', () => {
    const count = (): number => page.posted.filter(([{ type, token }]) => type === 'upmade-widget-press' && token === 'abc').length;
    page.dispatch('pointerdown', { button: 2 });
    page.dispatch('pointerdown', { button: 0, ctrlKey: true });
    page.dispatch('contextmenu', { clientX: 1, clientY: 2 });
    expect(count()).toBe(0);

    page.dispatch('pointerdown', { button: 0, defaultPrevented: true }, [new FakeElement('button')]);
    expect(count()).toBe(1);
    page.dispatch('contextmenu', { clientX: 1, clientY: 2, defaultPrevented: true });
    expect(count()).toBe(2);
    page.dispatch('contextmenu', { clientX: 1, clientY: 2 }, [new FakeElement('input')]);
    expect(count()).toBe(3);
  });

  describe('moving', () => {
    const handle = new FakeElement('handle');
    const press = (path: FakeElement[]): any => page.dispatch('pointerdown', { button: 0, isPrimary: true, pointerId: 1, screenX: 10, screenY: 20 }, path);

    it('moves the widget at its handle, but not with the controls in it', () => {
      press([new FakeElement('button'), handle]);
      press([new FakeElement('div')]);
      expect(page.inputs).toEqual([]);

      press([new FakeElement('span'), handle]);
      const selection = page.dispatch('selectstart');
      page.dispatch('pointermove', { pointerId: 1, screenX: 15, screenY: 25 });
      page.dispatch('pointermove', { pointerId: 2, screenX: 99, screenY: 99 });
      page.dispatch('pointerup', { pointerId: 1, screenX: 15, screenY: 25 });
      page.dispatch('pointermove', { pointerId: 1, screenX: 50, screenY: 50 });
      expect(page.inputs).toEqual([
        { type: 'move', phase: 'start', screenX: 10, screenY: 20 },
        { type: 'move', phase: 'move', screenX: 15, screenY: 25 },
        { type: 'move', phase: 'end', screenX: 15, screenY: 25 },
      ]);
      expect(selection.defaultPrevented).toBe(true);
      expect(page.dispatch('selectstart').defaultPrevented).toBe(false);
    });

    it('moves the widget anywhere if the board says so and it has no handle', () => {
      const allow = (source: unknown): any => page.dispatch('message', { source, data: { type: 'upmade-widget-drag', isDraggable: true } });
      allow({});
      press([new FakeElement('div')]);
      expect(page.inputs).toEqual([]);

      allow(page.parent);
      press([new FakeElement('button')]);
      expect(page.inputs).toEqual([]);
      press([new FakeElement('div')]);
      expect(page.inputs).toHaveLength(1);

      page.hasHandle = true;
      press([new FakeElement('div')]);
      expect(page.inputs).toHaveLength(1);
    });
  });

  it('keeps the browser from opening dropped files and links', () => {
    const drop = (types: string[], init: Record<string, unknown> = {}, path: FakeElement[] = []): boolean =>
      page.dispatch('drop', { dataTransfer: { types }, ...init }, path).defaultPrevented;
    const input = new FakeElement('input');

    expect(drop(['Files'])).toBe(true);
    expect(drop(['text/uri-list'])).toBe(true);
    expect(drop(['text/plain'], {}, [input])).toBe(false);
    expect(page.dispatch('dragover', { dataTransfer: { types: ['Files'] } }).dataTransfer.dropEffect).toBe('none');
  });
});
