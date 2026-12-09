import { UpmadeText } from './text.class';
import { UpmadeCore } from '../core/core.class';
import { UpmadeKeyboardHelper } from '../../helpers/keyboard.helper';
import { UpmadeDevicesHelper } from '../../helpers/devices.helper';

// Mock prosemirror modules
jest.mock('prosemirror-state', () => ({
  EditorState: {
    create: jest.fn(() => ({
      doc: {
        content: { size: 10 },
        textContent: 'test content',
        toJSON: jest.fn(() => ({ type: 'doc', content: [] })),
      },
      tr: {
        replaceWith: jest.fn().mockReturnThis(),
        setSelection: jest.fn().mockReturnThis(),
        setMeta: jest.fn().mockReturnThis(),
        getMeta: jest.fn(() => false),
        docChanged: false,
      },
      schema: {
        nodeFromJSON: jest.fn(() => ({ content: {} })),
      },
      apply: jest.fn(function () {
        return this;
      }),
    })),
  },
  TextSelection: {
    create: jest.fn(() => ({})),
  },
}));

jest.mock('prosemirror-view', () => ({
  EditorView: jest.fn().mockImplementation((_element, _options) => {
    const mockDom = document.createElement('div');
    mockDom.classList.add('ProseMirror');
    return {
      dom: mockDom,
      state: {
        doc: {
          content: { size: 10 },
          textContent: 'test content',
          toJSON: jest.fn(() => ({ type: 'doc', content: [] })),
        },
        tr: {
          replaceWith: jest.fn().mockReturnThis(),
          setSelection: jest.fn().mockReturnThis(),
          setMeta: jest.fn().mockReturnThis(),
          getMeta: jest.fn(() => false),
        },
        schema: {
          nodeFromJSON: jest.fn(() => ({ content: {} })),
        },
        apply: jest.fn(function () {
          return this;
        }),
      },
      updateState: jest.fn(),
      dispatch: jest.fn(),
      focus: jest.fn(),
      setProps: jest.fn(),
      posAtCoords: jest.fn(() => ({ pos: 5 })),
      destroy: jest.fn(),
    };
  }),
}));

jest.mock('prosemirror-model', () => ({
  Schema: jest.fn().mockImplementation(() => ({
    node: jest.fn(() => ({})),
    spec: { nodes: {}, marks: {} },
  })),
}));

jest.mock('prosemirror-schema-basic', () => ({
  schema: { spec: { nodes: {}, marks: {} } },
}));

jest.mock('prosemirror-schema-list', () => ({
  addListNodes: jest.fn(() => ({})),
}));

jest.mock('prosemirror-keymap', () => ({
  keymap: jest.fn(() => ({})),
}));

jest.mock('prosemirror-commands', () => ({
  baseKeymap: {},
}));

jest.mock('../../helpers/keyboard.helper', () => ({
  UpmadeKeyboardHelper: {
    disableInteractiveWidget: jest.fn(),
    enableInteractiveWidget: jest.fn(),
    forceHideKeyboard: jest.fn(),
  },
}));

jest.mock('../../helpers/devices.helper', () => ({
  UpmadeDevicesHelper: {
    isIOS: jest.fn(() => false),
    isTouchDevice: jest.fn(() => false),
  },
}));

describe('UpmadeText', () => {
  let textObject: UpmadeText;
  let mockCore: jest.Mocked<UpmadeCore>;
  let mockObjectsUpdate: jest.Mock;
  let mockObjectsConsolidate: jest.Mock;
  let mockSetState: jest.Mock;
  let mockRerender: jest.Mock;
  let mockEmitObjectsChange: jest.Mock;
  let mockEmitObjectsAdded: jest.Mock;
  let mockEmitObjectsUpdated: jest.Mock;

  const createMockCore = (): jest.Mocked<UpmadeCore> => {
    const objectsUpdate = jest.fn();
    const objectsConsolidate = jest.fn();
    const setState = jest.fn();
    const rerender = jest.fn();
    const emitObjectsChange = jest.fn();
    const emitObjectsAdded = jest.fn();
    const emitObjectsUpdated = jest.fn();

    mockObjectsUpdate = objectsUpdate;
    mockObjectsConsolidate = objectsConsolidate;
    mockSetState = setState;
    mockRerender = rerender;
    mockEmitObjectsChange = emitObjectsChange;
    mockEmitObjectsAdded = emitObjectsAdded;
    mockEmitObjectsUpdated = emitObjectsUpdated;

    return {
      store: {
        state: {
          scale: 1,
          translateX: 0,
          translateY: 0,
          viewportWidth: 1000,
          viewportHeight: 800,
          objects: {
            update: objectsUpdate,
            consolidateTemporaryItems: objectsConsolidate,
          },
          activeWorkspace: {
            id: 'workspace-1',
          },
          pointers: new Map(),
        },
        get objects() { return this.state.objects; },
        currentZIndex: 1,
        setState: setState,
      },
      anchorManager: {
        updateAnchorsForObject: jest.fn(),
      },
      rerender: rerender,
      themeManager: {
        currentTheme: 'light',
      },
      engine: {
        emitObjectsChange: emitObjectsChange,
        emitObjectsAdded: emitObjectsAdded,
        emitObjectsUpdated: emitObjectsUpdated,
      },
      toolRegistry: {
        getTool: jest.fn(() => ({ name: 'text' })),
      },
    } as unknown as jest.Mocked<UpmadeCore>;
  };

  beforeEach(() => {
    mockCore = createMockCore();

    // Use static create method to properly initialize the text object
    textObject = UpmadeText.create(mockCore, 12, 'Helvetica');
    textObject.translateX = 10;
    textObject.translateY = 20;
    textObject.fontColor = { light: '#ff0000', dark: '#ff0000' };
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should create a text object with default values when no config provided', () => {
      const defaultText = new UpmadeText();

      expect(defaultText.fontFamily).toBe('Arial');
      expect(defaultText.fontSize).toBe(8);
      expect(defaultText.fontColor).toEqual({ light: '#000000', dark: '#ffffff' });
      expect(defaultText.__class__).toBe('UpmadeText');
      expect(defaultText.isEditable).toBe(true);
      expect(defaultText.isEditing).toBe(false);
      expect(defaultText.rows).toBe(1);
    });

    it('should set default property values', () => {
      expect(textObject.isDebugInfoVisible).toBe(true);
      expect(textObject.isEditable).toBe(true);
      expect(textObject.isEditing).toBe(false);
      expect(textObject.content).toBeNull();
      expect(textObject.uneditedObject).toBeNull();
    });

    it('should convert constructor rotation from degrees to radians', () => {
      const configuredText = new UpmadeText({
        text: 'Hello',
        rotation: -90,
      });

      expect(configuredText.rotation).toBeCloseTo(-Math.PI / 2);
    });
  });

  describe('static create', () => {
    it('should create a text object with core reference and workspace id', () => {
      const createdText = UpmadeText.create(mockCore, 14, 'Georgia');

      expect(createdText._core).toBe(mockCore);
      expect(createdText.workspaceId).toBe('workspace-1');
      expect(createdText.zIndex).toBe(1);
      expect(createdText.fontSize).toBe(14);
      expect(createdText.fontFamily).toBe('Georgia');
    });

    it('should generate a unique id', () => {
      const text1 = UpmadeText.create(mockCore);
      const text2 = UpmadeText.create(mockCore);

      expect(text1.id).toBeDefined();
      expect(text2.id).toBeDefined();
      expect(text1.id).not.toBe(text2.id);
    });

    it('should set transparent background', () => {
      const createdText = UpmadeText.create(mockCore);

      expect(createdText.backgroundColor).toEqual({ light: 'transparent', dark: 'transparent' });
    });

    it('should create an editor', () => {
      const createdText = UpmadeText.create(mockCore);

      expect(createdText.editor).toBeDefined();
    });

    it('should convert create rotation from degrees to radians', () => {
      const createdText = UpmadeText.create(mockCore, 12, 'Helvetica', undefined, -90);

      expect(createdText.rotation).toBeCloseTo(-Math.PI / 2);
    });
  });

  describe('isEmpty getter', () => {
    it('should return true when editor is null', () => {
      textObject.editor = null;

      expect(textObject.isEmpty).toBe(true);
    });

    it('should return true when document content size is 0', () => {
      Object.defineProperty(textObject.editor!.state.doc.content, 'size', { value: 0, writable: true });

      expect(textObject.isEmpty).toBe(true);
    });

    it('should return true when text content is empty', () => {
      Object.defineProperty(textObject.editor!.state.doc, 'textContent', { value: '   ', writable: true });

      expect(textObject.isEmpty).toBe(true);
    });

    it('should return false when there is text content', () => {
      Object.defineProperty(textObject.editor!.state.doc.content, 'size', { value: 10, writable: true });
      Object.defineProperty(textObject.editor!.state.doc, 'textContent', { value: 'Hello World', writable: true });

      expect(textObject.isEmpty).toBe(false);
    });
  });

  describe('mount', () => {
    it('should set elementRef and isMounted to true', () => {
      textObject.isMounted = false;
      const mockElement = document.createElement('div');

      // Mock isInViewport to return true
      jest.spyOn(textObject, 'isInViewport').mockReturnValue(true);

      textObject.mount(mockElement);

      expect(textObject.elementRef).toBe(mockElement);
      expect(textObject.isMounted).toBe(true);
    });

    it('should not mount if element is null', () => {
      textObject.isMounted = false;
      textObject.mount(null as unknown as HTMLDivElement);

      expect(textObject.isMounted).toBe(false);
    });

    it('should not mount if not in viewport', () => {
      textObject.isMounted = false;
      const mockElement = document.createElement('div');

      jest.spyOn(textObject, 'isInViewport').mockReturnValue(false);

      textObject.mount(mockElement);

      expect(textObject.isMounted).toBe(false);
    });

    it('should apply font styles to element', () => {
      const mockElement = document.createElement('div');
      jest.spyOn(textObject, 'isInViewport').mockReturnValue(true);

      textObject.mount(mockElement);

      expect(mockElement.style.fontFamily).toBe('Helvetica');
      expect(mockElement.style.fontSize).toBe('12pt');
      expect(mockElement.style.color).toBe('#ff0000');
      expect(mockElement.style.whiteSpace).toBe('pre-wrap');
      expect(mockElement.style.wordWrap).toBe('break-word');
    });

    it('should resolve font color using the current core theme', () => {
      const mockElement = document.createElement('div');
      textObject.fontColor = { light: '#111111', dark: '#eeeeee' };
      Object.defineProperty(mockCore.themeManager, 'currentTheme', { value: 'dark', configurable: true });
      jest.spyOn(textObject, 'isInViewport').mockReturnValue(true);

      textObject.mount(mockElement);

      expect(mockElement.style.color).toBe('#eeeeee');
    });

    it('should append editor dom to element', () => {
      const mockElement = document.createElement('div');
      jest.spyOn(textObject, 'isInViewport').mockReturnValue(true);

      textObject.mount(mockElement);

      expect(mockElement.children.length).toBe(1);
      expect(mockElement.children[0]).toBe(textObject.editor!.dom);
    });

    it('mounts where the platform has no ResizeObserver', () => {
      expect(typeof ResizeObserver).toBe('undefined');
      textObject.isMounted = false;
      jest.spyOn(textObject, 'isInViewport').mockReturnValue(true);

      textObject.mount(document.createElement('div'));

      expect(textObject.isMounted).toBe(true);
    });

    it('should not remount if already mounted with same element', () => {
      const mockElement = document.createElement('div');
      jest.spyOn(textObject, 'isInViewport').mockReturnValue(true);

      textObject.mount(mockElement);
      const appendChildSpy = jest.spyOn(mockElement, 'appendChild');

      textObject.mount(mockElement);

      expect(appendChildSpy).not.toHaveBeenCalled();
    });
  });

  describe('measuring when rendered', () => {
    /** Stands in for the browser's `ResizeObserver`, which the test environment lacks. */
    class FakeResizeObserver {
      static instances: FakeResizeObserver[] = [];
      readonly observed = new Set<Element>();

      constructor(private readonly callback: ResizeObserverCallback) {
        FakeResizeObserver.instances.push(this);
      }

      observe(target: Element) {
        this.observed.add(target);
      }

      unobserve(target: Element) {
        this.observed.delete(target);
      }

      disconnect() {
        this.observed.clear();
      }

      /** Reports that the targets changed size, as the browser does after a layout. */
      resize(...targets: Element[]) {
        this.callback(targets.map(target => ({ target }) as ResizeObserverEntry), this as unknown as ResizeObserver);
      }
    }

    /** The latest observer of texts' elements: the one of `mockCore` once a text of it was mounted in the test. */
    const resizeObserver = () => FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1];

    let frames: FrameRequestCallback[];
    let requestAnimationFrameSpy: jest.SpyInstance;
    let element: HTMLDivElement;

    /** Runs the frames requested so far, as the browser does on its next frame. */
    const runFrames = () => {
      const requested = frames;
      frames = [];
      requested.forEach(frame => frame(0));
    };

    /** Lays the element out at a size, as the browser would. */
    const layOut = (target: HTMLElement, width: number, height: number) => {
      Object.defineProperty(target, 'scrollWidth', { value: width, configurable: true });
      Object.defineProperty(target, 'scrollHeight', { value: height, configurable: true });
    };

    /** Renders the text, as the engine does on every render, and runs the measurement that schedules, if any. */
    const renderAndMeasure = (target: HTMLDivElement = element) => {
      textObject.mount(target);
      runFrames();
    };

    beforeAll(() => {
      (globalThis as any).ResizeObserver = FakeResizeObserver;
    });

    afterAll(() => {
      delete (globalThis as any).ResizeObserver;
    });

    beforeEach(() => {
      frames = [];
      requestAnimationFrameSpy = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
      jest.spyOn(textObject, 'isInViewport').mockReturnValue(true);
      element = document.createElement('div');
      document.body.appendChild(element);
      layOut(element, 200, 30);
    });

    afterEach(() => {
      requestAnimationFrameSpy.mockRestore();
      document.body.innerHTML = '';
    });

    it('measures the text in the frame after it is mounted', () => {
      textObject.mount(element);

      expect(frames).toHaveLength(1);
      runFrames();
      expect(textObject.width).toBe(200);
      expect(textObject.height).toBe(30);
    });

    it('does not measure again when rendered again unchanged, e.g. on every frame of a pan or zoom', () => {
      renderAndMeasure();

      textObject.mount(element);
      textObject.mount(element);
      textObject.mount(element);

      expect(frames).toHaveLength(0);
    });

    it.each<[string, (text: UpmadeText) => void]>([
      ['font size', text => (text.fontSize = 18)],
      ['font family', text => (text.fontFamily = 'Georgia')],
      ['minimum width', text => (text.initialWidth += 10)],
      ['minimum height', text => (text.initialHeight += 10)],
      ['scale factor', text => (text.scaleFactor = 2)],
      ['width, e.g. set by a remote update', text => (text.width = 999)],
      ['height', text => (text.height = 999)],
      ['content, e.g. set by a remote update', text => ((text.editor as any).state = { ...text.editor!.state, doc: { content: { size: 12 } } })],
      ['editability', text => ((text.editor as any).editable = true)],
    ])('measures again once its %s changed', (_change, change) => {
      renderAndMeasure();

      change(textObject);
      layOut(element, 260, 40);
      textObject.mount(element);

      expect(frames).toHaveLength(1);
      runFrames();
      expect(textObject.width).toBe(260 * textObject.scaleFactor);
      expect(textObject.height).toBe(40 * textObject.scaleFactor);

      textObject.mount(element);
      expect(frames).toHaveLength(0);
    });

    it('measures again once its element changed size although the text did not, e.g. because a web font loaded', () => {
      renderAndMeasure();
      expect(resizeObserver().observed.has(element)).toBe(true);

      layOut(element, 210, 45);
      resizeObserver().resize(element);

      expect(frames).toHaveLength(1);
      runFrames();
      expect(textObject.width).toBe(210);
      expect(textObject.height).toBe(45);
      textObject.mount(element);
      expect(frames).toHaveLength(0);
    });

    it('observes its element once however often it is rendered', () => {
      renderAndMeasure();
      const observe = jest.spyOn(resizeObserver(), 'observe');

      textObject.mount(element);
      textObject.mount(element);

      expect(observe).not.toHaveBeenCalled();
    });

    it('stops observing an element that was removed, and observes it again when mounted in it again', () => {
      renderAndMeasure();

      element.remove();
      resizeObserver().resize(element);
      expect(frames).toHaveLength(0);
      expect(resizeObserver().observed.has(element)).toBe(false);

      document.body.appendChild(element);
      renderAndMeasure();
      expect(resizeObserver().observed.has(element)).toBe(true);
      // The browser reports the size of an element when it starts to observe it.
      layOut(element, 200, 60);
      resizeObserver().resize(element);
      runFrames();
      expect(textObject.height).toBe(60);
    });

    it('does not observe an element out of the document, which would only be reported once it has a size', () => {
      const observers = FakeResizeObserver.instances.length;
      element.remove();

      renderAndMeasure();

      expect(FakeResizeObserver.instances).toHaveLength(observers);
    });

    it('stops observing the elements of a core once told to, e.g. when its engine is disconnected', () => {
      renderAndMeasure();
      const observer = resizeObserver();
      const disconnect = jest.spyOn(observer, 'disconnect');

      UpmadeText.unobserveElements(mockCore);
      expect(disconnect).toHaveBeenCalledTimes(1);

      // A text mounted afterwards, e.g. when the engine is connected again, is observed again.
      textObject.mount(element);
      expect(resizeObserver()).not.toBe(observer);
      expect(resizeObserver().observed.has(element)).toBe(true);
    });

    it('observes the texts of each core with an observer of its own', () => {
      renderAndMeasure();
      const observer = resizeObserver();
      const otherText = UpmadeText.create({ ...mockCore } as unknown as UpmadeCore, 12, 'Helvetica');
      jest.spyOn(otherText, 'isInViewport').mockReturnValue(true);
      const otherElement = document.createElement('div');
      document.body.appendChild(otherElement);

      otherText.mount(otherElement);
      UpmadeText.unobserveElements(mockCore);

      expect(resizeObserver()).not.toBe(observer);
      expect(resizeObserver().observed.has(otherElement)).toBe(true);
    });

    it('stops observing the element it left for another', () => {
      renderAndMeasure();
      const otherElement = document.createElement('div');
      document.body.appendChild(otherElement);
      layOut(otherElement, 300, 30);
      renderAndMeasure(otherElement);

      resizeObserver().resize(element);

      expect(frames).toHaveLength(0);
      expect(resizeObserver().observed.has(element)).toBe(false);
      expect(resizeObserver().observed.has(otherElement)).toBe(true);
    });

    it('measures a change while the viewport pans or zooms', () => {
      renderAndMeasure();
      (mockCore.store.state as any).isPanning = true;
      (mockCore.store.state as any).isScaling = true;

      textObject.fontSize = 18;
      textObject.mount(element);

      expect(frames).toHaveLength(1);
    });

    it('measures when mounted into another element', () => {
      renderAndMeasure();
      const otherElement = document.createElement('div');
      layOut(otherElement, 300, 30);

      renderAndMeasure(otherElement);

      expect(textObject.width).toBe(300);
    });

    it('measures again when rendered after a measurement found no layout, e.g. while hidden', () => {
      const width = textObject.width;
      layOut(element, 0, 0);
      renderAndMeasure();
      expect(textObject.width).toBe(width);

      layOut(element, 200, 30);
      textObject.mount(element);

      expect(frames).toHaveLength(1);
      runFrames();
      expect(textObject.width).toBe(200);
    });

    it('measures once per frame however often it is rendered and changed before', () => {
      textObject.mount(element);
      textObject.fontSize = 18;
      textObject.mount(element);
      textObject.invalidateMeasurement();

      expect(frames).toHaveLength(1);
      runFrames();
      textObject.mount(element);
      expect(frames).toHaveLength(0);
    });

    it('does not measure again when rendered after it was measured right away, e.g. while typing', () => {
      renderAndMeasure();

      (textObject.editor as any).state = { ...textObject.editor!.state, doc: { content: { size: 12 } } };
      layOut(element, 230, 30);
      textObject.adjustSizeOnInput();
      textObject.mount(element);

      expect(textObject.width).toBe(230);
      expect(frames).toHaveLength(0);
    });

    it('measures a copy when it is mounted, although the original was measured', () => {
      renderAndMeasure();
      const copy = textObject.copy();
      jest.spyOn(copy, 'isInViewport').mockReturnValue(true);
      const copyElement = document.createElement('div');
      layOut(copyElement, 220, 30);

      copy.mount(copyElement);

      expect(frames).toHaveLength(1);
      runFrames();
      expect(copy.width).toBe(220);
    });

    it('measures a clone that takes the element of the original over, e.g. when an undo restores it', () => {
      renderAndMeasure();
      const clone = textObject.clone() as UpmadeText;
      jest.spyOn(clone, 'isInViewport').mockReturnValue(true);
      layOut(element, 240, 30);

      clone.mount(element);
      expect(frames).toHaveLength(1);
      runFrames();
      expect(clone.width).toBe(240);

      // An image that loads afterwards resizes the clone, not the original.
      layOut(element, 240, 90);
      resizeObserver().resize(element);
      runFrames();
      expect(clone.height).toBe(90);
      expect(textObject.height).toBe(30);
    });

    it('keeps how it was measured off the object, so it is not serialized, synced or copied', () => {
      // A spy on the instance would be one of its own keys, which `serialize()` cannot clone.
      const isInViewportSpy = jest.spyOn(UpmadeText.prototype, 'isInViewport').mockReturnValue(true);
      const text = UpmadeText.create(mockCore, 12, 'Helvetica');
      const ownKeys = Object.keys(text);
      const serializedKeys = Object.keys(text.serialize());

      text.mount(element);
      runFrames();

      expect(text.width).toBe(200);
      expect(Object.keys(text)).toEqual(ownKeys);
      expect(Object.keys(text.serialize())).toEqual(serializedKeys);
      isInViewportSpy.mockRestore();
    });
  });

  describe('setContent', () => {
    it('should set content property', () => {
      const content = { type: 'doc', content: [{ type: 'paragraph' }] };
      textObject.setContent(content);

      expect(textObject.content).toEqual(content);
    });

    it('should dispatch transaction to editor when content is provided', () => {
      const content = { type: 'doc', content: [{ type: 'paragraph' }] };
      textObject.setContent(content);

      expect(textObject.editor!.dispatch).toHaveBeenCalled();
    });

    it('should not dispatch if content is null', () => {
      textObject.setContent(null);

      expect(textObject.editor!.dispatch).not.toHaveBeenCalled();
    });

    it('should not dispatch if editor is null', () => {
      textObject.editor = null;
      const content = { type: 'doc', content: [] };

      expect(() => textObject.setContent(content)).not.toThrow();
    });
  });

  describe('adjustSizeOnInput', () => {
    it('should not adjust if element is not mounted', () => {
      textObject.isMounted = false;
      const originalWidth = textObject.width;

      textObject.adjustSizeOnInput();

      expect(textObject.width).toBe(originalWidth);
    });

    it('should update width and height based on element scroll dimensions', () => {
      const mockElement = document.createElement('div');
      Object.defineProperty(mockElement, 'scrollWidth', { value: 200, configurable: true });
      Object.defineProperty(mockElement, 'scrollHeight', { value: 100, configurable: true });

      textObject.elementRef = mockElement;
      textObject.isMounted = true;
      textObject.scaleFactor = 1;

      textObject.adjustSizeOnInput();

      expect(textObject.width).toBe(200);
      expect(textObject.height).toBe(100);
    });

    it('should apply scale factor to dimensions', () => {
      const mockElement = document.createElement('div');
      Object.defineProperty(mockElement, 'scrollWidth', { value: 200, configurable: true });
      Object.defineProperty(mockElement, 'scrollHeight', { value: 100, configurable: true });

      textObject.elementRef = mockElement;
      textObject.isMounted = true;
      textObject.scaleFactor = 2;

      textObject.adjustSizeOnInput();

      expect(textObject.width).toBe(400);
      expect(textObject.height).toBe(200);
    });
  });

  describe('resize', () => {
    beforeEach(() => {
      textObject.width = 100;
      textObject.height = 50;
      textObject.scaleFactor = 1;
    });

    it('should update position', () => {
      textObject.resize(50, 75, 200, 100);

      expect(textObject.translateX).toBe(50);
      expect(textObject.translateY).toBe(75);
    });

    it('should calculate uniform scale factor', () => {
      textObject.resize(0, 0, 200, 100);

      // Original: 100x50, new: 200x100
      // scaleX = 200/100 = 2, scaleY = 100/50 = 2
      // scaleFactor = min(2, 2) = 2
      expect(textObject.scaleFactor).toBe(2);
    });

    it('should not resize if width is less than or equal to 1', () => {
      const originalWidth = textObject.width;
      const originalScaleFactor = textObject.scaleFactor;

      textObject.resize(0, 0, 0.5, 100);

      expect(textObject.width).toBe(originalWidth);
      expect(textObject.scaleFactor).toBe(originalScaleFactor);
    });

    it('should not resize if height is less than or equal to 1', () => {
      const originalHeight = textObject.height;
      const originalScaleFactor = textObject.scaleFactor;

      textObject.resize(0, 0, 200, 0.5);

      expect(textObject.height).toBe(originalHeight);
      expect(textObject.scaleFactor).toBe(originalScaleFactor);
    });

    it('should call objects.update after resizing', () => {
      textObject.resize(0, 0, 200, 100);

      expect(mockObjectsUpdate).toHaveBeenCalledWith(textObject);
    });
  });

  describe('focus', () => {
    it('should dispatch selection and focus editor', () => {
      textObject.focus({ x: 0, y: 0 });

      expect(textObject.editor!.dispatch).toHaveBeenCalled();
      expect(textObject.editor!.focus).toHaveBeenCalled();
    });

    it('should use coordinates when provided', () => {
      textObject.focus({ x: 100, y: 200 });

      expect(textObject.editor!.posAtCoords).toHaveBeenCalledWith({ left: 100, top: 200 });
      expect(textObject.editor!.focus).toHaveBeenCalled();
    });

    it('should scroll into view on iOS', () => {
      jest.useFakeTimers();
      (UpmadeDevicesHelper.isIOS as jest.Mock).mockReturnValue(true);

      const scrollIntoViewMock = jest.fn();
      textObject.editor!.dom.scrollIntoView = scrollIntoViewMock;

      textObject.focus({ x: 100, y: 200 });

      jest.advanceTimersByTime(300);

      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });

      jest.useRealTimers();
    });
  });

  describe('edit', () => {
    it('should not start editing while the object is loading', () => {
      textObject.isLoading = true;

      textObject.edit();

      expect(UpmadeKeyboardHelper.disableInteractiveWidget).not.toHaveBeenCalled();
      expect(textObject.uneditedObject).toBeNull();
    });

    it('should disable interactive widget', () => {
      textObject.edit();

      expect(UpmadeKeyboardHelper.disableInteractiveWidget).toHaveBeenCalled();
    });

    it('should clone current object as uneditedObject', () => {
      textObject.edit();

      expect(textObject.uneditedObject).toBeDefined();
      expect(textObject.uneditedObject).not.toBe(textObject);
    });

    it('should set active tool to text', () => {
      textObject.edit();

      expect(mockSetState).toHaveBeenCalledWith('activeTool', expect.anything());
      expect(mockCore.toolRegistry.getTool).toHaveBeenCalledWith('text');
    });

    it('should set editor to editable', () => {
      textObject.edit();

      expect(textObject.editor!.setProps).toHaveBeenCalled();
    });

    it('should set isEditing to true', () => {
      textObject.edit();

      expect(textObject.isEditing).toBe(true);
    });

    it('should call rerender', () => {
      textObject.edit();

      expect(mockRerender).toHaveBeenCalled();
    });

    it('should enable interactive widget', () => {
      textObject.edit();

      expect(UpmadeKeyboardHelper.enableInteractiveWidget).toHaveBeenCalled();
    });
  });

  describe('save', () => {
    beforeEach(() => {
      textObject.isEditing = true;
    });

    it('should save content from editor state', () => {
      jest.useFakeTimers();

      textObject.save();

      jest.runAllTimers();

      expect(textObject.content).toBeDefined();

      jest.useRealTimers();
    });

    it('should set editor to non-editable', () => {
      textObject.save();

      expect(textObject.editor!.setProps).toHaveBeenCalled();
    });

    it('should set isEditing to false', () => {
      textObject.save();

      expect(textObject.isEditing).toBe(false);
    });

    it('should consolidate temporary items', () => {
      textObject.save();

      expect(mockObjectsConsolidate).toHaveBeenCalled();
    });

    it('should call objects.update', () => {
      textObject.save();

      expect(mockObjectsUpdate).toHaveBeenCalledWith(textObject);
    });

    it('should emit objects change', () => {
      textObject.save();

      expect(mockEmitObjectsChange).toHaveBeenCalled();
      expect(mockEmitObjectsUpdated).toHaveBeenCalled();
      expect(mockEmitObjectsAdded).not.toHaveBeenCalled();
    });
  });

  describe('handlePointerDown', () => {
    it('should stop propagation when editing', () => {
      textObject.isEditing = true;
      const mockEvent = { stopPropagation: jest.fn() } as unknown as PointerEvent;

      textObject.handlePointerDown(mockEvent);

      expect(mockEvent.stopPropagation).toHaveBeenCalled();
    });

    it('should not stop propagation when not editing', () => {
      textObject.isEditing = false;
      const mockEvent = { stopPropagation: jest.fn() } as unknown as PointerEvent;

      textObject.handlePointerDown(mockEvent);

      expect(mockEvent.stopPropagation).not.toHaveBeenCalled();
    });
  });

  describe('handlePointerMove', () => {
    it('should stop propagation when editing and pointer is not tracked', () => {
      textObject.isEditing = true;
      const mockEvent = { stopPropagation: jest.fn(), pointerId: 1 } as unknown as PointerEvent;
      mockCore.store.state.pointers.clear();

      textObject.handlePointerMove(mockEvent);

      expect(mockEvent.stopPropagation).toHaveBeenCalled();
    });

    it('should not stop propagation when editing and pointer is tracked', () => {
      textObject.isEditing = true;
      const mockEvent = { stopPropagation: jest.fn(), pointerId: 1 } as unknown as PointerEvent;
      mockCore.store.state.pointers.set(1, mockEvent);

      textObject.handlePointerMove(mockEvent);

      expect(mockEvent.stopPropagation).not.toHaveBeenCalled();
    });

    it('should not stop propagation when not editing', () => {
      textObject.isEditing = false;
      const mockEvent = { stopPropagation: jest.fn(), pointerId: 1 } as unknown as PointerEvent;

      textObject.handlePointerMove(mockEvent);

      expect(mockEvent.stopPropagation).not.toHaveBeenCalled();
    });
  });

  describe('handlePointerUp', () => {
    it('should stop propagation when editing and pointer is not tracked', () => {
      textObject.isEditing = true;
      const mockEvent = { stopPropagation: jest.fn(), pointerId: 1 } as unknown as PointerEvent;
      mockCore.store.state.pointers.clear();

      textObject.handlePointerUp(mockEvent);

      expect(mockEvent.stopPropagation).toHaveBeenCalled();
    });

    it('should not stop propagation when editing and pointer is tracked', () => {
      textObject.isEditing = true;
      const mockEvent = { stopPropagation: jest.fn(), pointerId: 1 } as unknown as PointerEvent;
      mockCore.store.state.pointers.set(1, mockEvent);

      textObject.handlePointerUp(mockEvent);

      expect(mockEvent.stopPropagation).not.toHaveBeenCalled();
    });

    it('should not stop propagation when not editing', () => {
      textObject.isEditing = false;
      const mockEvent = { stopPropagation: jest.fn(), pointerId: 1 } as unknown as PointerEvent;

      textObject.handlePointerUp(mockEvent);

      expect(mockEvent.stopPropagation).not.toHaveBeenCalled();
    });
  });

  describe('copy', () => {
    it('should create a copy with a new id', () => {
      const copied = textObject.copy();

      expect(copied.id).not.toBe(textObject.id);
    });

    it('should create a new editor for the copy', () => {
      const originalEditor = textObject.editor;
      const copied = textObject.copy();

      expect(copied.editor).toBeDefined();
      expect(copied.editor).not.toBe(originalEditor);
    });

    it('should copy content to new text object', () => {
      textObject.content = { type: 'doc', content: [{ type: 'paragraph' }] };

      const copied = textObject.copy();

      // setContent should have been called on the copied editor
      expect(copied.editor!.dispatch).toHaveBeenCalled();
    });

    it('should preserve font properties', () => {
      const copied = textObject.copy();

      expect(copied.fontSize).toBe(textObject.fontSize);
      expect(copied.fontFamily).toBe(textObject.fontFamily);
      expect(copied.fontColor).toBe(textObject.fontColor);
    });
  });

  describe('serialize', () => {
    it('should exclude _core from serialization', () => {
      const serialized = textObject.serialize();

      expect(serialized._core).toBeUndefined();
    });

    it('should exclude _elementRef from serialization', () => {
      const serialized = textObject.serialize();

      expect(serialized._elementRef).toBeUndefined();
    });

    it('should exclude _schema from serialization', () => {
      const serialized = textObject.serialize();

      expect(serialized._schema).toBeUndefined();
    });

    it('should exclude editor from serialization', () => {
      const serialized = textObject.serialize();

      expect(serialized.editor).toBeUndefined();
    });

    it('should exclude uneditedObject from serialization', () => {
      textObject.uneditedObject = textObject.clone() as UpmadeText;
      const serialized = textObject.serialize();

      expect(serialized.uneditedObject).toBeUndefined();
    });

    it('should exclude totalWidth and totalHeight getters', () => {
      const serialized = textObject.serialize();

      expect(serialized.totalWidth).toBeUndefined();
      expect(serialized.totalHeight).toBeUndefined();
    });

    it('should include text-specific properties', () => {
      textObject.content = { type: 'doc', content: [] };
      const serialized = textObject.serialize();

      expect(serialized.fontSize).toBe(12);
      expect(serialized.fontFamily).toBe('Helvetica');
      expect(serialized.fontColor).toEqual({ light: '#ff0000', dark: '#ff0000' });
      expect(serialized.content).toEqual({ type: 'doc', content: [] });
    });
  });

  describe('deserialize', () => {
    it('should assign all properties from object', () => {
      const data = {
        id: 'test-id',
        translateX: 100,
        translateY: 200,
        fontSize: 18,
        fontFamily: 'Courier',
        fontColor: '#0000ff',
        width: 300,
        height: 100,
      };

      textObject.deserialize(data);

      expect(textObject.id).toBe('test-id');
      expect(textObject.translateX).toBe(100);
      expect(textObject.translateY).toBe(200);
      expect(textObject.fontSize).toBe(18);
      expect(textObject.fontFamily).toBe('Courier');
      expect(textObject.fontColor).toBe('#0000ff');
    });

    it('should set content when provided', () => {
      const content = { type: 'doc', content: [{ type: 'paragraph' }] };
      const data = { content };

      const setContentSpy = jest.spyOn(textObject, 'setContent');
      textObject.deserialize(data);

      expect(setContentSpy).toHaveBeenCalledWith(content);
    });

    it('should return the object itself', () => {
      const result = textObject.deserialize({ width: 100 });

      expect(result).toBe(textObject);
    });
  });

  describe('clone', () => {
    it('should create a copy with the same id', () => {
      textObject.width = 200;
      textObject.height = 100;

      const cloned = textObject.clone();

      expect(cloned.id).toBe(textObject.id);
      expect(cloned.width).toBe(200);
      expect(cloned.height).toBe(100);
    });

    it('should create an independent object', () => {
      const cloned = textObject.clone();
      cloned.width = 500;

      expect(textObject.width).not.toBe(500);
    });
  });
});
