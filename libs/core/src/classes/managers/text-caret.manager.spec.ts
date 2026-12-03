import { EditorState, TextSelection } from 'prosemirror-state';
import { schema } from 'prosemirror-schema-basic';
import { UpmadeTextCaretManager, UPMADE_CARET_LAYER_CLASS, UPMADE_CARET_TYPING_IDLE_MS } from './text-caret.manager';
import { UpmadeDevicesHelper } from '../../helpers/devices.helper';

/** A caret on screen, as the browser reports it: top-left corner and line length. */
interface ScreenCaret {
  x: number;
  y: number;
  height: number;
}

/** The parts of an EditorView the manager reads, with layout faked through `caretAt`. */
interface FakeView {
  dom: HTMLElement;
  state: EditorState;
  editable: boolean;
  composing: boolean;
  focused: boolean;
  caretAt: (pos: number) => ScreenCaret;
  hasFocus(): boolean;
  domAtPos(pos: number): { node: Node; offset: number };
  coordsAtPos(pos: number): { left: number; right: number; top: number; bottom: number };
}

describe('UpmadeTextCaretManager', () => {
  let manager: UpmadeTextCaretManager;
  let core: any;
  let objects: Map<string, any>;
  let frames: FrameRequestCallback[];
  let originalRaf: typeof requestAnimationFrame;
  let containers: HTMLElement[];

  const createView = (text: string, caretAt: (pos: number) => ScreenCaret = () => ({ x: 0, y: 0, height: 0 })): FakeView => {
    const doc = schema.node('doc', null, [schema.node('paragraph', null, text ? [schema.text(text)] : [])]);
    const dom = document.createElement('div');
    dom.className = 'ProseMirror';
    const view: FakeView = {
      dom,
      state: EditorState.create({ doc }),
      editable: false,
      composing: false,
      focused: false,
      caretAt,
      hasFocus() {
        return view.focused;
      },
      domAtPos: () => ({ node: dom, offset: 0 }),
      coordsAtPos: pos => {
        const caret = view.caretAt(pos);
        return { left: caret.x, right: caret.x, top: caret.y, bottom: caret.y + caret.height };
      },
    };
    return view;
  };

  const createTarget = (id: string, view: FakeView, overrides: Record<string, unknown> = {}) => {
    const target = {
      id,
      editor: view as any,
      scale: 1,
      rotation: 0,
      fontColor: { light: '#112233', dark: '#eeeeee' },
      boundingBox: { x: 0, y: 0, width: 200, height: 40 },
      ...overrides,
    };
    objects.set(id, target);
    return target;
  };

  /** Lays the layer out at `origin` on screen, `zoom` screen px per layer px, turned by `angle` (radians). */
  const placeLayer = (layer: HTMLElement, origin: { x: number; y: number }, zoom = 1, angle = 0) => {
    const axis = layer.querySelector('.upmade-caret-axis') as HTMLElement;
    const at = (x: number, y: number) => () => ({ left: x, top: y, right: x, bottom: y, width: 0, height: 0, x, y }) as DOMRect;
    layer.getBoundingClientRect = at(origin.x, origin.y);
    axis.getBoundingClientRect = at(origin.x + 100 * zoom * Math.cos(angle), origin.y + 100 * zoom * Math.sin(angle));
  };

  /** Renders the object as the engine does: the editor in its container, the caret layer right after it. */
  const mount = (target: { editor: any }, origin = { x: 0, y: 0 }, zoom = 1, angle = 0) => {
    const box = document.createElement('div');
    const host = document.createElement('div');
    host.appendChild(target.editor.dom);
    const layer = document.createElement('div');
    layer.className = UPMADE_CARET_LAYER_CLASS;
    box.appendChild(host);
    box.appendChild(layer);
    document.body.appendChild(box);
    containers.push(box);
    manager.mountLayer(target as any, layer);
    placeLayer(layer, origin, zoom, angle);
    return { host, layer };
  };

  const transaction = (overrides: Partial<{ docChanged: boolean; selectionSet: boolean; fromRemote: boolean }> = {}) =>
    ({
      docChanged: !!overrides.docChanged,
      selectionSet: !!overrides.selectionSet,
      getMeta: (key: string) => (key === 'fromRemote' ? overrides.fromRemote : undefined),
    }) as any;

  const flushFrames = () => {
    const pending = frames;
    frames = [];
    pending.forEach(callback => callback(0));
  };

  const editAt = (view: FakeView, pos: number) => {
    view.editable = true;
    view.focused = true;
    view.state = view.state.apply(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
  };

  const bars = (layer: HTMLElement) => Array.from(layer.querySelectorAll('.upmade-caret')) as HTMLElement[];

  /** Lays the editor element out on screen, unscaled and unturned, for the bounds the carets are kept in. */
  const layOutEditor = (view: FakeView, box: { left: number; top: number; width: number; height: number }) => {
    Object.defineProperty(view.dom, 'offsetWidth', { configurable: true, value: box.width });
    Object.defineProperty(view.dom, 'offsetHeight', { configurable: true, value: box.height });
    view.dom.getBoundingClientRect = () =>
      ({ ...box, right: box.left + box.width, bottom: box.top + box.height, x: box.left, y: box.top }) as DOMRect;
  };

  /** Fakes `document.createRange` for collapsed ranges, whose client rects `rectsAt` gives per text node and offset. */
  const fakeRanges = (rectsAt: (node: Node, offset: number) => Partial<DOMRect>[]) => {
    const setStart = jest.fn();
    let at: [Node, number] | null = null;
    (document as any).createRange = () => ({
      setStart: (node: Node, offset: number) => {
        setStart(node, offset);
        at = [node, offset];
      },
      collapse: () => undefined,
      getClientRects: () => (at ? rectsAt(...at) : []),
    });
    return setStart;
  };

  beforeEach(() => {
    frames = [];
    containers = [];
    originalRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => frames.push(callback)) as typeof requestAnimationFrame;
    jest.spyOn(UpmadeDevicesHelper, 'isMobile').mockReturnValue(false);
    objects = new Map();
    core = {
      store: { state: { scale: 2, isPanning: false, isScaling: false }, objects: { findById: (id: string) => objects.get(id) } },
      themeManager: { currentTheme: 'light' },
    };
    manager = new UpmadeTextCaretManager(core);
  });

  afterEach(() => {
    containers.forEach(container => container.remove());
    globalThis.requestAnimationFrame = originalRaf;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("the person's caret", () => {
    it('is drawn while they edit, at the caret in the layer px, and hides the native one', () => {
      // 2 screen px per layer px: a caret at layer (30, 4), 16 high.
      const view = createView('Hello', () => ({ x: 100 + 2 * 30, y: 50 + 2 * 4, height: 2 * 16 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target, { x: 100, y: 50 }, 2);

      editAt(view, 3);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      const [bar] = bars(layer);
      expect(bar.classList.contains('is-local')).toBe(true);
      expect(bar.style.transform).toBe('translate(30px, 4px)');
      expect(bar.style.height).toBe('16px');
      expect(host.classList.contains('upmade-caret-custom')).toBe(true);
      // The text's colour is the default; the width is divided by the zoom.
      expect(layer.style.color).toBe('#112233');
      expect(layer.style.getPropertyValue('--caret-zoom')).toBe('2');
    });

    it('follows the selection', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      editAt(view, 1);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));
      editAt(view, 4);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(bars(layer)).toHaveLength(1);
      expect(bars(layer)[0].style.transform).toBe('translate(40px, 0px)');
    });

    it.each([
      ['the editor lost focus', (view: FakeView) => (view.focused = false)],
      ['the editor is not editable', (view: FakeView) => (view.editable = false)],
      ['an IME composition is going on', (view: FakeView) => (view.composing = true)],
      [
        'text is selected',
        (view: FakeView) => (view.state = view.state.apply(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 4)))),
      ],
    ])('gives way to the native caret when %s', (_case, change) => {
      const view = createView('Hello', () => ({ x: 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));
      expect(bars(layer)).toHaveLength(1);

      change(view);
      manager.handleEditorEvent(target as any);
      flushFrames();

      expect(bars(layer)).toHaveLength(0);
      expect(host.classList.contains('upmade-caret-custom')).toBe(false);
      expect(manager.hasCarets('t1')).toBe(false);
    });

    it('is left to the native caret on phones and tablets', () => {
      jest.spyOn(UpmadeDevicesHelper, 'isMobile').mockReturnValue(true);
      const view = createView('Hello', () => ({ x: 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(bars(layer)).toHaveLength(0);
      expect(host.classList.contains('upmade-caret-custom')).toBe(false);
    });

    it('is not drawn without the engine layer', () => {
      const view = createView('Hello', () => ({ x: 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const host = document.createElement('div');
      host.appendChild(view.dom);
      document.body.appendChild(host);
      containers.push(host);
      editAt(view, 2);

      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(host.classList.contains('upmade-caret-custom')).toBe(false);
    });

    it('stays solid while they type, then blinks again', () => {
      jest.useFakeTimers();
      const view = createView('Hello', () => ({ x: 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      editAt(view, 2);

      manager.handleEditorUpdate(target as any, transaction({ docChanged: true }));
      expect(bars(layer)[0].classList.contains('is-typing')).toBe(true);

      jest.advanceTimersByTime(UPMADE_CARET_TYPING_IDLE_MS);
      flushFrames();
      expect(bars(layer)[0].classList.contains('is-typing')).toBe(false);
    });

    it('does not count remote changes as typing', () => {
      const view = createView('Hello', () => ({ x: 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      editAt(view, 2);

      manager.handleEditorUpdate(target as any, transaction({ docChanged: true, fromRemote: true }));

      expect(bars(layer)[0].classList.contains('is-typing')).toBe(false);
    });

    it('restarts the blink when the caret moves', () => {
      const view = createView('Hello', () => ({ x: 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));
      const before = bars(layer)[0].classList.contains('is-blink-alt');

      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(bars(layer)[0].classList.contains('is-blink-alt')).toBe(!before);
    });

    it('measures a rotated text from the layer’s own transform', () => {
      // Turned by 90°: the caret, a vertical line in the layer from (20, 0) to (20, 10), is horizontal on screen.
      const view = createView('Hello');
      const text = document.createTextNode('Hello');
      view.dom.appendChild(text);
      view.domAtPos = () => ({ node: text, offset: 2 });
      const range = {
        setStart: jest.fn(),
        collapse: jest.fn(),
        getClientRects: () => [{ left: 100 - 10, top: 50 + 20, width: 10, height: 0 }],
      };
      (document as any).createRange = () => range;
      const target = createTarget('t1', view);
      try {
        const { layer } = mount(target, { x: 100, y: 50 }, 1, Math.PI / 2);
        editAt(view, 3);

        manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

        expect(range.setStart).toHaveBeenCalledWith(text, 2);
        expect(bars(layer)[0].style.transform).toBe('translate(20px, 0px)');
        expect(bars(layer)[0].style.height).toBe('10px');
      } finally {
        delete (document as any).createRange;
      }
    });

    it('is left to the native caret at a line wrap, where the browser may show it on either line', () => {
      const view = createView('Hello world');
      const text = document.createTextNode('Hello world');
      view.dom.appendChild(text);
      view.domAtPos = () => ({ node: text, offset: 6 });
      // The end of the first line and the start of the second.
      let rects: Partial<DOMRect>[] = [
        { left: 60, top: 0, width: 0, height: 20 },
        { left: 0, top: 20, width: 0, height: 20 },
      ];
      fakeRanges(() => rects);
      const target = createTarget('t1', view);
      try {
        const { host, layer } = mount(target);
        editAt(view, 7);
        manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

        expect(bars(layer)).toHaveLength(0);
        expect(host.classList.contains('upmade-caret-custom')).toBe(false);

        rects = [{ left: 70, top: 20, width: 0, height: 20 }];
        manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));
        expect(bars(layer)[0].style.transform).toBe('translate(70px, 20px)');
        expect(host.classList.contains('upmade-caret-custom')).toBe(true);
      } finally {
        delete (document as any).createRange;
      }
    });

    it('is measured in the text of a bold or linked run next to it', () => {
      const view = createView('Hello');
      const strong = document.createElement('strong');
      const text = document.createTextNode('Hello');
      strong.appendChild(text);
      view.dom.appendChild(strong);
      // At the end of the run ProseMirror gives the paragraph; on the side before, the text inside the run.
      view.domAtPos = ((_pos: number, side?: number) => (side === -1 ? { node: text, offset: 5 } : { node: view.dom, offset: 1 })) as any;
      const setStart = fakeRanges(() => [{ left: 50, top: 0, width: 0, height: 20 }]);
      const target = createTarget('t1', view);
      try {
        const { layer } = mount(target, { x: 0, y: 0 }, 1, Math.PI / 2);
        editAt(view, 6);
        manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

        expect(setStart).toHaveBeenCalledWith(text, 5);
        expect(bars(layer)).toHaveLength(1);
      } finally {
        delete (document as any).createRange;
      }
    });

    it('is left to the native caret in a turned text next to anything but text, where it would be measured askew', () => {
      const view = createView('Hello', () => ({ x: 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target, { x: 0, y: 0 }, 1, Math.PI / 6);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(bars(layer)).toHaveLength(0);
      expect(host.classList.contains('upmade-caret-custom')).toBe(false);
    });

    it('stays within the editor after spaces at the end of a full line, like the native caret', () => {
      const view = createView('Hello', () => ({ x: 260, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      layOutEditor(view, { left: 0, top: 0, width: 200, height: 20 });
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(bars(layer)[0].style.transform).toBe('translate(200px, 0px)');
    });

    it('is left to the native caret where a line wraps between a plain and a bold run', () => {
      const view = createView('Hello world');
      const plain = document.createTextNode('Hello ');
      const strong = document.createElement('strong');
      const bold = document.createTextNode('world');
      strong.appendChild(bold);
      view.dom.append(plain, strong);
      // Between the runs ProseMirror gives the paragraph; on either side, the text of that run.
      view.domAtPos = ((_pos: number, side?: number) =>
        side === -1 ? { node: plain, offset: 6 } : side === 1 ? { node: bold, offset: 0 } : { node: view.dom, offset: 1 }) as any;
      // The plain run ends the first line, the bold one starts the second.
      let boldStart: Partial<DOMRect> = { left: 0, top: 20, width: 0, height: 20 };
      fakeRanges(node => (node === plain ? [{ left: 60, top: 0, width: 0, height: 20 }] : [boldStart]));
      const target = createTarget('t1', view);
      try {
        const { host, layer } = mount(target);
        editAt(view, 7);
        manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

        expect(bars(layer)).toHaveLength(0);
        expect(host.classList.contains('upmade-caret-custom')).toBe(false);

        // On one line, both runs meet where the caret is drawn.
        boldStart = { left: 60, top: 0, width: 0, height: 20 };
        manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));
        expect(bars(layer)[0].style.transform).toBe('translate(60px, 0px)');
      } finally {
        delete (document as any).createRange;
      }
    });

    it('is left to the native caret at a line wrap in a slightly turned text, where both lines start at the same height', () => {
      const view = createView('Hello world');
      const text = document.createTextNode('Hello world');
      view.dom.appendChild(text);
      view.domAtPos = () => ({ node: text, offset: 6 });
      fakeRanges(() => [
        { left: 57, top: 19, width: 2, height: 20 },
        { left: 6, top: 19, width: 2, height: 20 },
      ]);
      const target = createTarget('t1', view);
      try {
        const { host, layer } = mount(target, { x: 0, y: 0 }, 1, Math.atan(1 / 3));
        editAt(view, 7);
        manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

        expect(bars(layer)).toHaveLength(0);
        expect(host.classList.contains('upmade-caret-custom')).toBe(false);
      } finally {
        delete (document as any).createRange;
      }
    });

    it('is left to the native caret in a line with right-to-left text, where a position has two places', () => {
      const view = createView('Hello שלום', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target);
      editAt(view, 3);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(bars(layer)).toHaveLength(0);
      expect(host.classList.contains('upmade-caret-custom')).toBe(false);
    });

    it('is left to the native caret in a text turned upside down next to anything but text', () => {
      const view = createView('Hello', () => ({ x: 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target, { x: 0, y: 0 }, 1, Math.PI);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(bars(layer)).toHaveLength(0);
    });

    it('moves to the text the person edits next', () => {
      const first = createView('One', () => ({ x: 10, y: 0, height: 20 }));
      const second = createView('Two', () => ({ x: 10, y: 0, height: 20 }));
      const a = createTarget('a', first);
      const b = createTarget('b', second);
      const { layer: layerA } = mount(a);
      const { layer: layerB } = mount(b);
      editAt(first, 1);
      manager.handleEditorUpdate(a as any, transaction({ selectionSet: true }));

      first.focused = false;
      editAt(second, 1);
      manager.handleEditorUpdate(b as any, transaction({ selectionSet: true }));
      flushFrames();

      expect(bars(layerA)).toHaveLength(0);
      expect(bars(layerB)).toHaveLength(1);
      expect(manager.hasCarets('a')).toBe(false);
      expect(manager.hasCarets('b')).toBe(true);
    });
  });

  describe("agents' carets", () => {
    const caret = (overrides: Record<string, unknown> = {}) => ({
      key: 'agent',
      objectId: 't1',
      color: '#7C3AED',
      isTyping: true,
      isFaded: false,
      ...overrides,
    });

    it('are drawn at the end of the text in the agent’s colour', () => {
      // "Hello" ends at position 6.
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);

      manager.setAgentCarets([caret()]);
      flushFrames();

      const [bar] = bars(layer);
      expect(bar.className).toBe('upmade-caret is-agent is-typing');
      expect(bar.style.getPropertyValue('--caret-agent-color')).toBe('#7C3AED');
      expect(bar.style.transform).toBe('translate(60px, 0px)');
    });

    it('blink once the agent stops typing and fade out once it idles', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setAgentCarets([caret()]);
      flushFrames();

      manager.setAgentCarets([caret({ isTyping: false })]);
      flushFrames();
      expect(bars(layer)[0].className).toBe('upmade-caret is-agent');

      manager.setAgentCarets([caret({ isTyping: false, isFaded: true })]);
      flushFrames();
      expect(bars(layer)[0].className).toBe('upmade-caret is-agent is-faded');
    });

    it('follow the text as the agent types', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setAgentCarets([caret()]);
      flushFrames();

      view.state = view.state.apply(view.state.tr.insertText(' world', 6));
      manager.handleEditorUpdate(target as any, transaction({ docChanged: true }));

      expect(bars(layer)[0].style.transform).toBe('translate(120px, 0px)');
    });

    it('are removed once the overlay drops them', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setAgentCarets([caret()]);
      flushFrames();

      manager.setAgentCarets([]);
      flushFrames();

      expect(bars(layer)).toHaveLength(0);
      expect(manager.getCaretPoint('t1')).toBeNull();
      expect(manager.hasCarets('t1')).toBe(false);
    });

    it('stack in the order of their keys when two agents typed into the same text', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);

      manager.setAgentCarets([caret({ key: 'r:7:b', color: '#00ff00' }), caret({ key: 'a', color: '#ff0000' })]);
      flushFrames();

      expect(bars(layer).map(bar => bar.style.getPropertyValue('--caret-agent-color'))).toEqual(['#ff0000', '#00ff00']);
    });

    it('give the world point of the caret’s top for the label', () => {
      // 2 screen px per layer px; the object is scaled by 2, so a layer px is a world unit, rotated by 90° about its centre.
      const view = createView('Hello', () => ({ x: 10 + 2 * 60, y: 20 + 2 * 4, height: 2 * 16 }));
      const target = createTarget('t1', view, { scale: 2, boundingBox: { x: 100, y: 200, width: 80, height: 20 } });
      mount(target, { x: 10, y: 20 }, 2);
      manager.setAgentCarets([caret()]);
      flushFrames();

      // Layer (60, 4) is the world offset (30, 2) from the object's top-left.
      expect(manager.getCaretPoint('t1')).toEqual({ x: 130, y: 202 });

      target.rotation = Math.PI / 2;
      const point = manager.getCaretPoint('t1')!;
      // About the centre (140, 210): (130, 202) is (-10, -8) from it, which turns to (8, -10).
      expect(point.x).toBeCloseTo(148);
      expect(point.y).toBeCloseTo(200);
    });

    it('give the label point only while the labels show at the caret', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      mount(target);
      manager.setAgentCarets([caret()]);
      flushFrames();
      expect(manager.getAgentLabelPoint('agent')).toBeNull();

      manager.setAgentCarets([caret({ isLabelAtCaret: true })]);
      flushFrames();
      expect(manager.getAgentLabelPoint('agent')).toEqual({ x: 60, y: 0 });
      expect(manager.getAgentLabelPoint('other')).toBeNull();
    });

    it('have no point while the text is not rendered', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      createTarget('t1', view);

      manager.setAgentCarets([caret()]);
      flushFrames();

      expect(manager.getCaretPoint('t1')).toBeNull();
    });

    it('survive the object being replaced by a fresh instance after a remote update', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target);
      manager.setAgentCarets([caret({ key: 'r:7:agent' })]);
      flushFrames();

      // The new instance's editor is built detached, then mounted into the same element. Until then the caret stays put,
      // and so does the agent's label.
      const fresh = createView('Hello there', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const replaced = createTarget('t1', fresh);
      manager.handleEditorUpdate(replaced as any, transaction({ docChanged: true, fromRemote: true }));
      expect(manager.getCaretPoint('t1')).toEqual({ x: 60, y: 0 });
      expect(bars(layer)[0].style.transform).toBe('translate(60px, 0px)');
      host.innerHTML = '';
      host.appendChild(fresh.dom);
      manager.mountLayer(replaced as any, layer);
      flushFrames();

      expect(bars(layer)).toHaveLength(1);
      expect(bars(layer)[0].style.transform).toBe('translate(120px, 0px)');
    });

    it('are not drawn where a shape cuts its overflowing text off, so the labels stay with the agent', () => {
      let end = 60;
      const view = createView('Hello', () => ({ x: 50, y: end, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target);
      // A shape's text container: as big as the shape, cutting the text off at its edges.
      host.style.overflow = 'hidden';
      Object.defineProperty(host, 'clientWidth', { configurable: true, value: 200 });
      Object.defineProperty(host, 'clientHeight', { configurable: true, value: 40 });
      layOutEditor(view, { left: 0, top: -20, width: 200, height: 100 });

      manager.setAgentCarets([caret()]);
      flushFrames();
      expect(bars(layer)).toHaveLength(0);
      expect(manager.getCaretPoint('t1')).toBeNull();

      end = 10;
      view.state = view.state.apply(view.state.tr.delete(1, 3));
      manager.handleEditorUpdate(target as any, transaction({ docChanged: true }));
      expect(bars(layer)).toHaveLength(1);
      expect(manager.getCaretPoint('t1')).toEqual({ x: 50, y: 10 });
    });

    it('show only their part inside a shape whose edge cuts through the last line', () => {
      const view = createView('Hello', () => ({ x: 50, y: 25, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target);
      host.style.overflow = 'hidden';
      Object.defineProperty(host, 'clientWidth', { configurable: true, value: 200 });
      Object.defineProperty(host, 'clientHeight', { configurable: true, value: 40 });
      layOutEditor(view, { left: 0, top: -20, width: 200, height: 100 });

      manager.setAgentCarets([caret()]);
      flushFrames();
      expect(bars(layer)[0].style.transform).toBe('translate(50px, 25px)');
      expect(bars(layer)[0].style.height).toBe('15px');
    });

    it('make way while the person edits that text, and come back once they stop', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setAgentCarets([caret({ isTyping: false })]);
      flushFrames();
      expect(bars(layer).map(bar => bar.classList.contains('is-agent'))).toEqual([true]);

      editAt(view, 2);
      manager.handleEditorEvent(target as any);
      flushFrames();
      expect(bars(layer).map(bar => bar.classList.contains('is-local'))).toEqual([true]);
      expect(manager.getCaretPoint('t1')).toBeNull();

      view.editable = false;
      view.focused = false;
      manager.handleEditorEvent(target as any);
      flushFrames();
      expect(bars(layer).map(bar => bar.classList.contains('is-agent'))).toEqual([true]);
    });

    it('keep their width on screen while the canvas zooms, measuring again once it stops', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setAgentCarets([caret()]);
      flushFrames();

      core.store.state.isScaling = true;
      core.store.state.scale = 4;
      manager.mountLayer(target as any, layer);
      expect(layer.style.getPropertyValue('--caret-zoom')).toBe('4');
      expect(frames).toHaveLength(0);

      core.store.state.isScaling = false;
      manager.mountLayer(target as any, layer);
      expect(frames).toHaveLength(1);
    });
  });

  describe("collaborators' carets", () => {
    const peer = (overrides: Record<string, unknown> = {}) => ({ key: 'u:7', objectId: 't1', head: 3, color: '#E11D48', ...overrides });
    const setDoc = (view: FakeView, text: string) => {
      view.state = EditorState.create({ doc: schema.node('doc', null, [schema.node('paragraph', null, text ? [schema.text(text)] : [])]) });
    };

    it('are drawn at the collaborator’s position, in their colour, with the world point of their top for the label', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view, { boundingBox: { x: 100, y: 200, width: 80, height: 20 } });
      const { layer } = mount(target);

      manager.setPeerCarets([peer()]);
      flushFrames();

      const [bar] = bars(layer);
      expect(bar.className).toBe('upmade-caret is-peer');
      expect(bar.style.getPropertyValue('--caret-peer-color')).toBe('#E11D48');
      expect(bar.style.transform).toBe('translate(30px, 0px)');
      expect(manager.getPeerCaretPoint('u:7')).toEqual({ x: 130, y: 200 });
      expect(manager.getPeerCaretPoint('u:8')).toBeNull();
      expect(manager.hasCarets('t1')).toBe(true);
    });

    it('each have their own position, also in the same text', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);

      manager.setPeerCarets([peer({ key: 'u:9', head: 5, color: '#00ff00' }), peer()]);
      flushFrames();

      expect(bars(layer).map(bar => [bar.style.transform, bar.style.getPropertyValue('--caret-peer-color')])).toEqual([
        ['translate(30px, 0px)', '#E11D48'],
        ['translate(50px, 0px)', '#00ff00'],
      ]);
      expect(manager.getPeerCaretPoint('u:9')).toEqual({ x: 50, y: 0 });
    });

    it.each([
      ['before the text', 0, 10],
      ['past the end of the text, e.g. everything selected', 7, 60],
      ['far past the end of a text that got shorter', 500, 60],
    ])('go to the nearest place for a caret from a position %s', (_case, head, x) => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);

      manager.setPeerCarets([peer({ head })]);
      flushFrames();

      expect(bars(layer)[0].style.transform).toBe(`translate(${x}px, 0px)`);
    });

    it('stay on the text as it changes until the collaborator’s next position comes, the blink restarting as they move', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setPeerCarets([peer({ head: 6 })]);
      flushFrames();
      expect(bars(layer)[0].className).toBe('upmade-caret is-peer');

      // Their edit comes before their caret does: the caret moves past what they typed at it.
      setDoc(view, 'Hello!');
      manager.handleEditorUpdate(target as any, transaction({ docChanged: true, fromRemote: true }));
      expect(bars(layer)[0].style.transform).toBe('translate(70px, 0px)');
      expect(bars(layer)[0].className).toBe('upmade-caret is-peer is-blink-alt');

      // Then their caret comes, where it already is.
      manager.setPeerCarets([peer({ head: 7 })]);
      flushFrames();
      expect(bars(layer)[0].style.transform).toBe('translate(70px, 0px)');
      expect(bars(layer)[0].className).toBe('upmade-caret is-peer is-blink-alt');

      // Someone else's edit before it moves it along; a new position of theirs moves it there.
      setDoc(view, 'Oh Hello!');
      manager.handleEditorUpdate(target as any, transaction({ docChanged: true, fromRemote: true }));
      expect(bars(layer)[0].style.transform).toBe('translate(100px, 0px)');
      manager.setPeerCarets([peer({ head: 1 })]);
      flushFrames();
      expect(bars(layer)[0].style.transform).toBe('translate(10px, 0px)');
    });

    it('take a position that comes to be in the text as it is then, not as it is once next drawn', () => {
      const view = createView('ab', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setPeerCarets([peer({ head: 3 })]);
      flushFrames();

      // Their caret after typing "c" comes, then the edit typing "d" before anything is drawn.
      setDoc(view, 'abc');
      manager.setPeerCarets([peer({ head: 4 })]);
      setDoc(view, 'abcd');
      manager.handleEditorUpdate(target as any, transaction({ docChanged: true, fromRemote: true }));
      flushFrames();

      expect(bars(layer)[0].style.transform).toBe('translate(50px, 0px)');
    });

    it.each([
      ['a letter typed after the same letter', 'aa', 3, 'aaa', 40],
      ['a letter typed between two of the same', 'aa', 2, 'aaa', 30],
      ['a letter deleted after the same letter', 'aaa', 4, 'aa', 30],
      ['a letter deleted between two of the same', 'aaa', 3, 'aa', 20],
      ['a new line started at the caret', 'ab', 2, null, 40],
    ])('follow %s at the caret', (_case, before, head, after, x) => {
      const view = createView(before, pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setPeerCarets([peer({ head })]);
      flushFrames();

      if (after === null) {
        view.state = view.state.apply(view.state.tr.split(head));
      } else {
        setDoc(view, after);
      }
      manager.handleEditorUpdate(target as any, transaction({ docChanged: true, fromRemote: true }));

      expect(bars(layer)[0].style.transform).toBe(`translate(${x}px, 0px)`);
    });

    it('stay while the person edits the same text, unlike agents’ carets', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);
      manager.setPeerCarets([peer()]);
      manager.setAgentCarets([{ key: 'agent', objectId: 't1', color: '#7C3AED', isTyping: false, isFaded: false }]);
      flushFrames();

      editAt(view, 1);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(bars(layer).map(bar => bar.className.split(' ')[1]).sort()).toEqual(['is-local', 'is-peer']);
      expect(manager.getPeerCaretPoint('u:7')).toEqual({ x: 30, y: 0 });
    });

    it('are removed once the collaborator stops editing, or moves to another text', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const other = createView('Other', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const otherTarget = createTarget('t2', other);
      const { layer } = mount(target);
      const { layer: otherLayer } = mount(otherTarget);
      manager.setPeerCarets([peer()]);
      flushFrames();

      manager.setPeerCarets([peer({ objectId: 't2', head: 2 })]);
      expect(manager.getPeerCaretPoint('u:7')).toBeNull();
      flushFrames();
      expect(bars(layer)).toHaveLength(0);
      expect(bars(otherLayer)[0].style.transform).toBe('translate(20px, 0px)');

      manager.setPeerCarets([]);
      flushFrames();
      expect(bars(otherLayer)).toHaveLength(0);
      expect(manager.getPeerCaretPoint('u:7')).toBeNull();
      expect(manager.hasCarets('t2')).toBe(false);
    });

    it('have no point while the text is not rendered, or the caret can’t be placed exactly', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      createTarget('t1', view);
      manager.setPeerCarets([peer()]);
      flushFrames();
      expect(manager.getPeerCaretPoint('u:7')).toBeNull();

      const rtl = createView('שלום', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const rtlTarget = createTarget('t2', rtl);
      const { layer } = mount(rtlTarget);
      manager.setPeerCarets([peer({ objectId: 't2' })]);
      flushFrames();
      expect(bars(layer)).toHaveLength(0);
      expect(manager.getPeerCaretPoint('u:7')).toBeNull();
    });

    it('survive the object being replaced by a fresh instance after a remote update', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target);
      manager.setPeerCarets([peer({ head: 6 })]);
      flushFrames();

      const fresh = createView('Hello there', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const replaced = createTarget('t1', fresh);
      manager.handleEditorUpdate(replaced as any, transaction({ docChanged: true, fromRemote: true }));
      expect(manager.getPeerCaretPoint('u:7')).toEqual({ x: 60, y: 0 });
      host.innerHTML = '';
      host.appendChild(fresh.dom);
      manager.mountLayer(replaced as any, layer);
      flushFrames();

      expect(bars(layer)).toHaveLength(1);
      expect(bars(layer)[0].style.transform).toBe('translate(120px, 0px)');
    });

    it('skip carets without an object, a key or a position, and a key given twice', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { layer } = mount(target);

      manager.setPeerCarets([peer({ objectId: '' }), peer({ key: '' }), peer({ head: NaN }), peer(), peer({ head: 1 })]);
      flushFrames();

      expect(bars(layer).map(bar => bar.style.transform)).toEqual(['translate(30px, 0px)']);
    });
  });

  describe("sharing the person's caret", () => {
    let setLocalTextCaret: jest.Mock;

    beforeEach(() => {
      setLocalTextCaret = jest.fn();
      core.store.objects.setLocalTextCaret = setLocalTextCaret;
    });

    it('shares where it is while they edit, sending only changes', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      mount(target);

      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));
      expect(setLocalTextCaret).toHaveBeenLastCalledWith({ objectId: 't1', head: 2 });
      manager.handleEditorEvent(target as any);
      flushFrames();
      expect(setLocalTextCaret).toHaveBeenCalledTimes(1);

      view.state = view.state.apply(view.state.tr.insertText('X', 2));
      manager.handleEditorUpdate(target as any, transaction({ docChanged: true }));
      expect(setLocalTextCaret).toHaveBeenLastCalledWith({ objectId: 't1', head: 3 });
      expect(setLocalTextCaret).toHaveBeenCalledTimes(2);
    });

    it('also shares it on phones and tablets, where the native caret shows, and with text selected', () => {
      jest.spyOn(UpmadeDevicesHelper, 'isMobile').mockReturnValue(true);
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      mount(target);
      editAt(view, 2);
      view.state = view.state.apply(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 4)));

      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      expect(setLocalTextCaret).toHaveBeenLastCalledWith({ objectId: 't1', head: 4 });
    });

    it('stops sharing it once they stop editing', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      mount(target);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      // Saving makes the editor read-only, then blurs it.
      view.editable = false;
      view.focused = false;
      manager.handleEditorEvent(target as any);

      expect(setLocalTextCaret).toHaveBeenLastCalledWith(null);
    });

    it('stops sharing it once the text they edit is replaced after a remote update, once the fresh instance is mounted', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { host, layer } = mount(target);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      // Built detached and read-only, like the copy kept to undo the edit: not a reason to stop yet.
      const fresh = createView('Hello there');
      const replaced = createTarget('t1', fresh);
      manager.handleEditorUpdate(replaced as any, transaction({ docChanged: true, fromRemote: true }));
      expect(setLocalTextCaret).toHaveBeenCalledTimes(1);

      host.innerHTML = '';
      host.appendChild(fresh.dom);
      manager.mountLayer(replaced as any, layer);
      flushFrames();
      expect(setLocalTextCaret).toHaveBeenLastCalledWith(null);
    });

    it('stops sharing it once the text they edit is gone', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const { host } = mount(target);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      objects.delete('t1');
      host.remove();
      manager.handleEditorEvent(target as any);

      expect(setLocalTextCaret).toHaveBeenLastCalledWith(null);
    });

    it('shares it through a new object map anew, and nothing through one while they edit nothing', () => {
      const view = createView('Hello', pos => ({ x: pos * 10, y: 0, height: 20 }));
      const target = createTarget('t1', view);
      const other = createTarget('t2', createView('Other'));
      mount(target);
      mount(other);
      editAt(view, 2);
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));

      // A workspace switch: a new map, with a new awareness state.
      const next = jest.fn();
      core.store.objects = { findById: (id: string) => objects.get(id), setLocalTextCaret: next };
      manager.handleEditorUpdate(other as any, transaction({ docChanged: true, fromRemote: true }));
      expect(next).not.toHaveBeenCalled();
      manager.handleEditorUpdate(target as any, transaction({ selectionSet: true }));
      expect(next).toHaveBeenLastCalledWith({ objectId: 't1', head: 2 });
    });
  });
});
