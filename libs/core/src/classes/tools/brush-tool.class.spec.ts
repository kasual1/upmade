import { UpmadeBrushTool } from './brush-tool.class';
import { UpmadeCore } from '../core/core.class';
import { UpmadePath } from '../objects/path.class';
import { UpmadeSelectionGroup } from '../objects/selection-group.class';
import { UpmadeSelectionBox } from '../objects/selection-box.class';
import { UpmadeEventHelper } from '../../helpers/event.helper';
import { DEFAULT_COLOR_PALETTE } from '../../constants/color-palette.constants';
import { DEFAULT_STROKE_SIZES } from '../../constants/stroke-size.constants';

jest.mock('../core/core.class');
jest.mock('../objects/path.class');
jest.mock('../../helpers/event.helper');

describe('UpmadeBrushTool', () => {
  let tool: UpmadeBrushTool;
  let mockCore: any;
  let mockObjectsMap: any;
  let mockState: any;
  let mockCreatedPath: any;
  let storedObjects: Map<string, any>;
  let pendingIds: Set<string>;
  let committedSnapshots: any[];
  let stateListeners: Map<string, Set<(...args: any[]) => void>>;
  let unsubscribeFns: jest.Mock[];
  let currentZIndexGetter: jest.Mock;
  let remotePendingZIndexes: number[];
  let beforeDestroyCallbacks: Set<() => void>;
  let strokeZIndex: number;
  let createdPathCount: number;

  const UpmadePathMock = UpmadePath as unknown as jest.Mock;

  const createMouseEvent = (overrides: Partial<PointerEvent> = {}): PointerEvent => {
    return {
      pointerType: 'mouse',
      button: 0,
      clientX: 100,
      clientY: 200,
      cancelable: true,
      preventDefault: jest.fn(),
      ...overrides,
    } as unknown as PointerEvent;
  };

  const createTouchEvent = (overrides: Partial<PointerEvent> = {}): PointerEvent => {
    return {
      pointerType: 'touch',
      clientX: 100,
      clientY: 200,
      cancelable: true,
      preventDefault: jest.fn(),
      ...overrides,
    } as unknown as PointerEvent;
  };

  const createPenEvent = (overrides: Partial<PointerEvent> = {}): PointerEvent => {
    return {
      pointerType: 'pen',
      clientX: 100,
      clientY: 200,
      cancelable: true,
      preventDefault: jest.fn(),
      ...overrides,
    } as unknown as PointerEvent;
  };

  const addCommittedObject = (id: string, zIndex: number): any => {
    const object = { id, zIndex };
    storedObjects.set(id, object);
    return object;
  };

  const changeActiveTool = (activeTool: any) => {
    const oldValue = mockState.activeTool;
    mockState.activeTool = activeTool;
    stateListeners.get('activeTool')?.forEach(listener => listener(activeTool, oldValue, 'activeTool'));
  };

  const activeToolListenerCount = () => stateListeners.get('activeTool')?.size ?? 0;

  const lastUpdatedPath = () => mockObjectsMap.update.mock.calls[mockObjectsMap.update.mock.calls.length - 1][0];

  beforeEach(() => {
    jest.clearAllMocks();

    storedObjects = new Map();
    pendingIds = new Set();
    committedSnapshots = [];
    beforeDestroyCallbacks = new Set();
    stateListeners = new Map();
    unsubscribeFns = [];
    strokeZIndex = 1;
    createdPathCount = 0;
    mockCreatedPath = undefined;

    // A small stand-in for UpmadeObjectMap: pending objects are stored locally until commit().
    mockObjectsMap = {
      insert: jest.fn((object: any, options: { pending?: boolean } = {}) => {
        storedObjects.set(object.id, object);
        if (options.pending) {
          pendingIds.add(object.id);
        }
        return true;
      }),
      update: jest.fn((object: any) => {
        if (!storedObjects.has(object.id)) {
          return false;
        }
        storedObjects.set(object.id, object);
        return true;
      }),
      commit: jest.fn((id: string) => {
        if (!pendingIds.delete(id)) {
          return false;
        }
        committedSnapshots.push({ ...storedObjects.get(id) });
        return true;
      }),
      discard: jest.fn((id: string) => {
        storedObjects.delete(id);
        pendingIds.delete(id);
      }),
      isPending: jest.fn((id: string) => pendingIds.has(id)),
      findById: jest.fn((id: string) => storedObjects.get(id)),
      filter: jest.fn((predicate: (object: any) => boolean) => Array.from(storedObjects.values()).filter(predicate)),
      some: jest.fn((predicate: (object: any) => boolean) => Array.from(storedObjects.values()).some(predicate)),
      setActiveDrawingObject: jest.fn(),
      stopUndoCapturing: jest.fn(),
      transaction: jest.fn((cb: () => void) => cb()),
      onBeforeDestroy: jest.fn((callback: () => void) => {
        beforeDestroyCallbacks.add(callback);
        return jest.fn(() => beforeDestroyCallbacks.delete(callback));
      }),
    };

    mockState = {
      isDrawing: false,
      scale: 1,
      translateX: 0,
      translateY: 0,
      lockDrawingScale: false,
      objects: mockObjectsMap,
      pointers: new Map(),
      activeTool: null,
    };

    remotePendingZIndexes = [];
    // Like the store: above every object but selection UI, and above the strokes collaborators are drawing.
    currentZIndexGetter = jest.fn(() => {
      let max = 0;
      for (const object of storedObjects.values()) {
        if (object.zIndex > max && !(object instanceof UpmadeSelectionGroup) && !(object instanceof UpmadeSelectionBox)) {
          max = object.zIndex;
        }
      }
      remotePendingZIndexes.forEach(zIndex => (max = Math.max(max, zIndex)));
      return max + 1;
    });

    mockCore = {
      store: {
        get state() { return mockState; },
        get objects() { return mockState.objects; },
        offsetX: 0,
        offsetY: 0,
        onStateChange: jest.fn((property: string, listener: (...args: any[]) => void) => {
          if (!stateListeners.has(property)) {
            stateListeners.set(property, new Set());
          }
          const listeners = stateListeners.get(property)!;
          listeners.add(listener);
          const unsubscribe = jest.fn(() => {
            listeners.delete(listener);
          });
          unsubscribeFns.push(unsubscribe);
          return unsubscribe;
        }),
      },
      engine: {
        emitObjectsChange: jest.fn(),
        emitObjectsAdded: jest.fn(),
        emitObjectsRemoved: jest.fn(),
        emitObjectsUpdated: jest.fn(),
      },
    } as unknown as jest.Mocked<UpmadeCore>;
    Object.defineProperty(mockCore.store, 'currentZIndex', { get: currentZIndexGetter, configurable: true });

    (UpmadePath.create as jest.Mock).mockImplementation((_core: any, options: any) => {
      createdPathCount++;
      const path = {
        ...options,
        id: `path-${createdPathCount}`,
        workspaceId: 'ws-1',
        userId: 'user-1',
        zIndex: strokeZIndex,
        isCompleted: false,
      };
      if (!mockCreatedPath) {
        mockCreatedPath = path;
      }
      return path;
    });
    // Like the real constructor: takes the geometry and colors from the config, but not the opacity.
    UpmadePathMock.mockImplementation(function (this: any, config: any) {
      this.points = config?.points ?? [];
      this.translateX = config?.translateX ?? 0;
      this.translateY = config?.translateY ?? 0;
      this.scale = config?.scale ?? 1;
      this.strokeWidth = config?.strokeWidth ?? 8;
      this.fill = config?.fill;
    });
    (UpmadeEventHelper.isLeftClick as jest.Mock).mockReturnValue(true);

    tool = new UpmadeBrushTool(mockCore);
    mockState.activeTool = tool;
  });

  afterEach(() => {
    // A stroke a test left unfinished still listens on window and document: finish it, so that the events later tests
    // dispatch do not reach it.
    tool.onDeactivate();
    jest.clearAllMocks();
  });

  // ============================================
  // Default properties
  // ============================================

  describe('default properties', () => {
    it('should have toolType brush', () => {
      expect(tool.toolType).toBe('brush');
    });

    it('should have default color from palette', () => {
      expect(tool.color).toEqual(DEFAULT_COLOR_PALETTE[0]);
    });

    it('should have default size of 6', () => {
      expect(tool.size).toBe(6);
    });

    it('should have default opacity of 1', () => {
      expect(tool.opacity).toBe(1);
    });

    it('should have default palette matching DEFAULT_COLOR_PALETTE', () => {
      expect(tool.palette).toEqual(DEFAULT_COLOR_PALETTE);
    });

    it('should have default sizes matching DEFAULT_STROKE_SIZES', () => {
      expect(tool.sizes).toEqual(DEFAULT_STROKE_SIZES);
    });

    it('should drop points closer than 3 screen pixels', () => {
      expect(UpmadeBrushTool.MIN_POINT_DISTANCE_PX).toBe(3);
    });
  });

  // ============================================
  // handlePointerDown - Mouse
  // ============================================

  describe('handlePointerDown (mouse)', () => {
    it('should call preventDefault when event is cancelable', () => {
      const event = createMouseEvent();

      tool.handlePointerDown(event);

      expect(event.preventDefault).toHaveBeenCalled();
    });

    it('should not call preventDefault when event is not cancelable', () => {
      const event = createMouseEvent({ cancelable: false });

      tool.handlePointerDown(event);

      expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it('should create a path on left click', () => {
      const event = createMouseEvent({ clientX: 150, clientY: 250 });

      tool.handlePointerDown(event);

      expect(UpmadePath.create).toHaveBeenCalledWith(mockCore, expect.objectContaining({
        points: [[150, 250]],
        fill: tool.color,
        strokeWidth: tool.size,
        opacity: tool.opacity,
      }));
      expect(mockState.isDrawing).toBe(true);
      expect(mockCreatedPath.isCompleted).toBe(false);
    });

    it('should insert the path as pending, so it stays local while drawn', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 150, clientY: 250 }));

      expect(mockObjectsMap.insert).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.insert).toHaveBeenCalledWith(mockCreatedPath, { pending: true });
      expect(mockObjectsMap.isPending('path-1')).toBe(true);
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsChange).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
    });

    it('should set the path as the active drawing object', () => {
      const event = createMouseEvent({ clientX: 150, clientY: 250 });

      tool.handlePointerDown(event);

      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenCalledWith('path-1');
      expect(mockObjectsMap.setActiveDrawingObject.mock.invocationCallOrder[0])
        .toBeGreaterThan(mockObjectsMap.insert.mock.invocationCallOrder[0]);
    });

    it('should start watching the active tool', () => {
      tool.handlePointerDown(createMouseEvent());

      expect(mockCore.store.onStateChange).toHaveBeenCalledWith('activeTool', expect.any(Function));
      expect(activeToolListenerCount()).toBe(1);
    });

    it('should not create a path on non-left click', () => {
      (UpmadeEventHelper.isLeftClick as jest.Mock).mockReturnValue(false);
      const event = createMouseEvent({ button: 2 });

      tool.handlePointerDown(event);

      expect(UpmadePath.create).not.toHaveBeenCalled();
      expect(mockObjectsMap.insert).not.toHaveBeenCalled();
      expect(mockCore.store.onStateChange).not.toHaveBeenCalled();
      expect(mockState.isDrawing).toBe(false);
    });

    it('should apply viewport offset to coordinates', () => {
      mockCore.store.offsetX = 50;
      mockCore.store.offsetY = 30;
      const event = createMouseEvent({ clientX: 200, clientY: 300 });

      tool.handlePointerDown(event);

      expect(UpmadePath.create).toHaveBeenCalledWith(mockCore, expect.objectContaining({
        points: [[200 - 50, 300 - 30]],
      }));
    });

    it('should use viewport scale as divider when lockDrawingScale is true', () => {
      mockState.scale = 2;
      mockState.lockDrawingScale = true;
      mockState.translateX = 100;
      mockState.translateY = 50;
      const event = createMouseEvent({ clientX: 200, clientY: 300 });

      tool.handlePointerDown(event);

      expect(UpmadePath.create).toHaveBeenCalledWith(mockCore, expect.objectContaining({
        points: [[200 / 2, 300 / 2]],
        translateX: -100 / 2,
        translateY: -50 / 2,
        scale: 1,
      }));
    });

    it('should use scale=viewportScale when lockDrawingScale is false', () => {
      mockState.scale = 2;
      mockState.lockDrawingScale = false;
      mockState.translateX = 100;
      mockState.translateY = 50;
      const event = createMouseEvent({ clientX: 200, clientY: 300 });

      tool.handlePointerDown(event);

      expect(UpmadePath.create).toHaveBeenCalledWith(mockCore, expect.objectContaining({
        points: [[200, 300]],
        translateX: -100,
        translateY: -50,
        scale: 2,
      }));
    });

    it('should finish the previous stroke before starting a new one', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 20 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 40 }));
      const firstPath = storedObjects.get('path-1');

      // No pointer up for the first stroke, e.g. it was lost outside the window.
      tool.handlePointerDown(createMouseEvent({ clientX: 100, clientY: 100 }));

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(firstPath.isCompleted).toBe(true);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([firstPath]);
      expect(mockObjectsMap.commit.mock.invocationCallOrder[0])
        .toBeLessThan(mockObjectsMap.insert.mock.invocationCallOrder[1]);

      expect(mockObjectsMap.insert).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'path-2' }), { pending: true });
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith('path-2');
      expect(mockObjectsMap.isPending('path-2')).toBe(true);
      expect(mockState.isDrawing).toBe(true);
      expect(unsubscribeFns[0]).toHaveBeenCalledTimes(1);
      expect(activeToolListenerCount()).toBe(1);
    });

    it('should commit the second stroke on its own pointer up', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 20 }));
      tool.handlePointerDown(createMouseEvent({ clientX: 100, clientY: 100 }));

      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.commit.mock.calls).toEqual([['path-1'], ['path-2']]);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(2);
      expect(mockState.isDrawing).toBe(false);
    });
  });

  // ============================================
  // handlePointerDown - Touch / Pen
  // ============================================

  describe('handlePointerDown (touch/pen)', () => {
    it('should create a path when exactly one pointer is active (touch)', () => {
      mockState.pointers.set(1, { clientX: 120, clientY: 220 });
      const event = createTouchEvent();

      tool.handlePointerDown(event);

      expect(UpmadePath.create).toHaveBeenCalledWith(mockCore, expect.objectContaining({
        points: [[120, 220]],
      }));
      expect(mockObjectsMap.insert).toHaveBeenCalledWith(mockCreatedPath, { pending: true });
      expect(mockState.isDrawing).toBe(true);
    });

    it('should set the active drawing object on single touch', () => {
      mockState.pointers.set(1, { clientX: 120, clientY: 220 });
      const event = createTouchEvent();

      tool.handlePointerDown(event);

      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenCalledWith('path-1');
    });

    it('should create a path when exactly one pointer is active (pen)', () => {
      mockState.pointers.set(1, { clientX: 120, clientY: 220 });
      const event = createPenEvent();

      tool.handlePointerDown(event);

      expect(UpmadePath.create).toHaveBeenCalled();
      expect(mockObjectsMap.insert).toHaveBeenCalledWith(mockCreatedPath, { pending: true });
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenCalledWith('path-1');
      expect(mockState.isDrawing).toBe(true);
    });

    it('should not create a path when multiple pointers are active', () => {
      mockState.pointers.set(1, { clientX: 120, clientY: 220 });
      mockState.pointers.set(2, { clientX: 300, clientY: 400 });
      const event = createTouchEvent();

      tool.handlePointerDown(event);

      expect(UpmadePath.create).not.toHaveBeenCalled();
      expect(mockObjectsMap.insert).not.toHaveBeenCalled();
      expect(mockCore.store.onStateChange).not.toHaveBeenCalled();
      expect(mockState.isDrawing).toBe(false);
    });

    it('should not create a path when no pointers are active', () => {
      const event = createTouchEvent();

      tool.handlePointerDown(event);

      expect(mockObjectsMap.insert).not.toHaveBeenCalled();
      expect(mockState.isDrawing).toBe(false);
    });

    it('should not finish the stroke when a second finger goes down', () => {
      mockState.pointers.set(1, { clientX: 120, clientY: 220 });
      tool.handlePointerDown(createTouchEvent());

      mockState.pointers.set(2, { clientX: 300, clientY: 400 });
      tool.handlePointerDown(createTouchEvent());

      expect(UpmadePath.create).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.isPending('path-1')).toBe(true);
    });

    it('should finish the previous stroke when a new single touch starts', () => {
      mockState.pointers.set(1, { clientX: 120, clientY: 220 });
      tool.handlePointerDown(createTouchEvent());

      mockState.pointers.clear();
      mockState.pointers.set(2, { clientX: 300, clientY: 400 });
      tool.handlePointerDown(createTouchEvent());

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(mockObjectsMap.insert).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'path-2', points: [[300, 400]] }), { pending: true });
      expect(mockState.isDrawing).toBe(true);
    });

    it('should round coordinates for touch input', () => {
      mockState.pointers.set(1, { clientX: 120.7, clientY: 220.3 });
      const event = createTouchEvent();

      tool.handlePointerDown(event);

      expect(UpmadePath.create).toHaveBeenCalledWith(mockCore, expect.objectContaining({
        points: [[121, 220]],
      }));
    });

    it('should apply lockDrawingScale for touch', () => {
      mockState.scale = 2;
      mockState.lockDrawingScale = true;
      mockState.pointers.set(1, { clientX: 200, clientY: 300 });
      const event = createTouchEvent();

      tool.handlePointerDown(event);

      expect(UpmadePath.create).toHaveBeenCalledWith(mockCore, expect.objectContaining({
        points: [[Math.round(200 / 2), Math.round(300 / 2)]],
        scale: 1,
      }));
    });
  });

  // ============================================
  // handlePointerMove - Mouse
  // ============================================

  describe('handlePointerMove (mouse)', () => {
    it('should call preventDefault when event is cancelable', () => {
      const event = createMouseEvent();

      tool.handlePointerMove(event);

      expect(event.preventDefault).toHaveBeenCalled();
    });

    it('should add point to existing path when drawing', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 50, clientY: 60 }));

      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 260 }));

      expect(UpmadePath).toHaveBeenLastCalledWith(expect.objectContaining({
        points: [[50, 60], [150, 260]],
        fill: tool.color,
        strokeWidth: tool.size,
      }));
      expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
      expect(lastUpdatedPath()).toBeInstanceOf(UpmadePath);
      expect(lastUpdatedPath().points).toEqual([[50, 60], [150, 260]]);
    });

    it('should preserve id, workspaceId, userId, zIndex and opacity on update', () => {
      strokeZIndex = 5;
      tool.opacity = 0.4;
      tool.handlePointerDown(createMouseEvent({ clientX: 50, clientY: 60 }));

      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 260 }));

      expect(mockObjectsMap.update).toHaveBeenCalledWith(expect.objectContaining({
        id: 'path-1',
        workspaceId: 'ws-1',
        userId: 'user-1',
        zIndex: 5,
        opacity: 0.4,
        isCompleted: false,
      }));
      expect(lastUpdatedPath()._core).toBe(mockCore);
    });

    it('should extend the latest state of the path on every move', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));

      tool.handlePointerMove(createMouseEvent({ clientX: 20, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 40, clientY: 10 }));

      expect(mockObjectsMap.update).toHaveBeenCalledTimes(3);
      expect(storedObjects.get('path-1').points).toEqual([[10, 10], [20, 10], [30, 10], [40, 10]]);
      expect(storedObjects.get('path-1').id).toBe('path-1');
      expect(storedObjects.get('path-1').isCompleted).toBe(false);
    });

    it('should not compute a new zIndex or scan the objects per move', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      currentZIndexGetter.mockClear();

      tool.handlePointerMove(createMouseEvent({ clientX: 20, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10 }));

      expect(mockObjectsMap.update).toHaveBeenCalledTimes(2);
      expect(currentZIndexGetter).not.toHaveBeenCalled();
      expect(UpmadePath.create).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.filter).not.toHaveBeenCalled();
      expect(storedObjects.get('path-1').zIndex).toBe(1);
    });

    it('should keep the stroke pending while drawn', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));

      tool.handlePointerMove(createMouseEvent({ clientX: 20, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10 }));

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.isPending('path-1')).toBe(true);
      expect(mockCore.engine.emitObjectsChange).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
      expect(mockObjectsMap.stopUndoCapturing).not.toHaveBeenCalled();
    });

    it('should use the viewport transform for the extended path', () => {
      mockState.scale = 2;
      mockState.lockDrawingScale = true;
      mockState.translateX = 100;
      mockState.translateY = 50;
      tool.handlePointerDown(createMouseEvent({ clientX: 200, clientY: 300 }));

      tool.handlePointerMove(createMouseEvent({ clientX: 220, clientY: 300 }));

      expect(UpmadePath).toHaveBeenLastCalledWith(expect.objectContaining({
        points: [[100, 150], [110, 150]],
        translateX: -50,
        translateY: -25,
        scale: 1,
      }));
    });

    it('should not update when not drawing', () => {
      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 260 }));

      expect(mockObjectsMap.update).not.toHaveBeenCalled();
    });

    it('should not update when current path is not found', () => {
      tool.handlePointerDown(createMouseEvent());
      mockObjectsMap.discard('path-1');

      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 260 }));

      expect(mockObjectsMap.update).not.toHaveBeenCalled();
    });

    // ============================================
    // Min-distance point filter
    // ============================================

    describe('min-distance point filter', () => {
      it('should not append a point when delta is below 3 screen pixels', () => {
        tool.handlePointerDown(createMouseEvent({ clientX: 50, clientY: 60 }));

        // Sub-threshold delta (2 px) — should be filtered out.
        tool.handlePointerMove(createMouseEvent({ clientX: 52, clientY: 60 }));

        expect(UpmadePath).not.toHaveBeenCalled();
        expect(mockObjectsMap.update).not.toHaveBeenCalled();
      });

      it('should append a point when delta is at or above 3 screen pixels', () => {
        tool.handlePointerDown(createMouseEvent({ clientX: 50, clientY: 60 }));

        // Exactly 3 px delta — should pass.
        tool.handlePointerMove(createMouseEvent({ clientX: 53, clientY: 60 }));

        expect(UpmadePath).toHaveBeenCalledTimes(1);
        expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
      });

      it('should measure the distance diagonally', () => {
        tool.handlePointerDown(createMouseEvent({ clientX: 50, clientY: 60 }));

        // 2 px in x and 2 px in y is ~2.83 px.
        tool.handlePointerMove(createMouseEvent({ clientX: 52, clientY: 62 }));
        expect(mockObjectsMap.update).not.toHaveBeenCalled();

        // 2 px in x and 3 px in y is ~3.6 px.
        tool.handlePointerMove(createMouseEvent({ clientX: 52, clientY: 63 }));
        expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
      });

      it('should drop multiple sub-threshold moves but accept the first above-threshold move', () => {
        tool.handlePointerDown(createMouseEvent({ clientX: 50, clientY: 60 }));

        // Sub-threshold jitters (each < 3 px from origin).
        tool.handlePointerMove(createMouseEvent({ clientX: 51, clientY: 60 }));
        tool.handlePointerMove(createMouseEvent({ clientX: 52, clientY: 60 }));

        expect(mockObjectsMap.update).not.toHaveBeenCalled();

        // Then a real move >= 3 px away.
        tool.handlePointerMove(createMouseEvent({ clientX: 53, clientY: 60 }));

        expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
        expect(storedObjects.get('path-1').points).toEqual([[50, 60], [53, 60]]);
      });

      it('should measure from the last stored point, not the last pointer position', () => {
        tool.handlePointerDown(createMouseEvent({ clientX: 50, clientY: 60 }));
        tool.handlePointerMove(createMouseEvent({ clientX: 60, clientY: 60 }));

        tool.handlePointerMove(createMouseEvent({ clientX: 62, clientY: 60 }));
        tool.handlePointerMove(createMouseEvent({ clientX: 63, clientY: 60 }));

        expect(mockObjectsMap.update).toHaveBeenCalledTimes(2);
        expect(storedObjects.get('path-1').points).toEqual([[50, 60], [60, 60], [63, 60]]);
      });

      it('should treat threshold as ~3 screen pixels when zoomed in (lockDrawingScale=true)', () => {
        // At scale 4 with lockDrawingScale=true, points are stored in world units
        // (screen / 4), so 4 screen px = 1 world unit > threshold 3/4=0.75 -> must append.
        mockState.scale = 4;
        mockState.lockDrawingScale = true;

        tool.handlePointerDown(createMouseEvent({ clientX: 200, clientY: 240 }));
        expect(storedObjects.get('path-1').points).toEqual([[50, 60]]);

        // Move by 4 screen pixels: clientX 204 -> world 51 (delta 1 world unit > 0.75 threshold).
        tool.handlePointerMove(createMouseEvent({ clientX: 204, clientY: 240 }));

        expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
      });

      it('should drop a sub-threshold screen move when zoomed in (lockDrawingScale=true)', () => {
        // At scale 4, threshold = 3/4 = 0.75 world units. A 2 screen px move = 0.5 world units -> below threshold.
        mockState.scale = 4;
        mockState.lockDrawingScale = true;

        tool.handlePointerDown(createMouseEvent({ clientX: 200, clientY: 240 }));

        // 2 screen px = 0.5 world units, which is < 0.75 threshold -> should be dropped.
        tool.handlePointerMove(createMouseEvent({ clientX: 202, clientY: 240 }));

        expect(mockObjectsMap.update).not.toHaveBeenCalled();
      });

      it('should append a point when the path has no points yet', () => {
        tool.handlePointerDown(createMouseEvent({ clientX: 50, clientY: 60 }));
        storedObjects.get('path-1').points = [];

        tool.handlePointerMove(createMouseEvent({ clientX: 51, clientY: 60 }));

        expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
        expect(storedObjects.get('path-1').points).toEqual([[51, 60]]);
      });
    });
  });

  // ============================================
  // handlePointerMove - Touch / Pen
  // ============================================

  describe('handlePointerMove (touch/pen)', () => {
    it('should add point when exactly one pointer is active', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());

      mockState.pointers.clear();
      mockState.pointers.set(1, { clientX: 150, clientY: 260 });
      tool.handlePointerMove(createTouchEvent());

      expect(UpmadePath).toHaveBeenLastCalledWith(expect.objectContaining({
        points: [[50, 60], [150, 260]],
      }));
      expect(mockObjectsMap.update).toHaveBeenCalledWith(expect.objectContaining({
        id: 'path-1',
        workspaceId: 'ws-1',
        userId: 'user-1',
        isCompleted: false,
      }));
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
    });

    it('should add point for pen with one pointer', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createPenEvent());

      mockState.pointers.set(1, { clientX: 70, clientY: 60 });
      tool.handlePointerMove(createPenEvent());

      expect(storedObjects.get('path-1').points).toEqual([[50, 60], [70, 60]]);
    });

    it('should not add point when multiple pointers are active', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());
      jest.clearAllMocks();

      mockState.pointers.set(2, { clientX: 300, clientY: 400 });
      tool.handlePointerMove(createTouchEvent());

      expect(mockObjectsMap.update).not.toHaveBeenCalled();
    });

    it('should not add a point closer than 3 pixels', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());

      mockState.pointers.set(1, { clientX: 52, clientY: 60 });
      tool.handlePointerMove(createTouchEvent());

      expect(mockObjectsMap.update).not.toHaveBeenCalled();
    });

    it('should round coordinates for touch move', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());

      mockState.pointers.clear();
      mockState.pointers.set(1, { clientX: 150.7, clientY: 260.3 });
      tool.handlePointerMove(createTouchEvent());

      expect(UpmadePath).toHaveBeenLastCalledWith(expect.objectContaining({
        points: [[50, 60], [151, 260]],
      }));
    });

    it('should not compute a new zIndex per move', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());
      currentZIndexGetter.mockClear();

      mockState.pointers.set(1, { clientX: 70, clientY: 60 });
      tool.handlePointerMove(createTouchEvent());
      mockState.pointers.set(1, { clientX: 90, clientY: 60 });
      tool.handlePointerMove(createTouchEvent());

      expect(mockObjectsMap.update).toHaveBeenCalledTimes(2);
      expect(currentZIndexGetter).not.toHaveBeenCalled();
      expect(UpmadePath.create).toHaveBeenCalledTimes(1);
    });
  });

  // ============================================
  // handlePointerUp - Mouse
  // ============================================

  describe('handlePointerUp (mouse)', () => {
    it('should call preventDefault when event is cancelable', () => {
      const event = createMouseEvent();

      tool.handlePointerUp(event);

      expect(event.preventDefault).toHaveBeenCalled();
    });

    it('should mark path as completed, commit it and emit change', () => {
      tool.handlePointerDown(createMouseEvent());
      const path = storedObjects.get('path-1');

      tool.handlePointerUp(createMouseEvent());

      expect(path.isCompleted).toBe(true);
      expect(mockObjectsMap.update).toHaveBeenCalledWith(path);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(mockObjectsMap.isPending('path-1')).toBe(false);
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([path]);
      expect(mockState.isDrawing).toBe(false);
    });

    it('should commit the latest state of the stroke', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 20, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10 }));
      const latestPath = storedObjects.get('path-1');

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots).toHaveLength(1);
      expect(committedSnapshots[0]).toEqual(expect.objectContaining({
        id: 'path-1',
        points: [[10, 10], [20, 10], [30, 10]],
        isCompleted: true,
      }));
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([latestPath]);
    });

    it('should update before committing and emit after committing', () => {
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      const updateOrder = mockObjectsMap.update.mock.invocationCallOrder;
      const commitOrder = mockObjectsMap.commit.mock.invocationCallOrder[0];
      expect(updateOrder[updateOrder.length - 1]).toBeLessThan(commitOrder);
      expect(commitOrder).toBeLessThan(mockCore.engine.emitObjectsChange.mock.invocationCallOrder[0]);
      expect(commitOrder).toBeLessThan(mockCore.engine.emitObjectsAdded.mock.invocationCallOrder[0]);
      expect(commitOrder).toBeLessThan(mockObjectsMap.stopUndoCapturing.mock.invocationCallOrder[0]);
    });

    it('should clear the active drawing object on pointer up', () => {
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
    });

    it('should clear current path id after completion', () => {
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      // Subsequent move should not update anything
      jest.clearAllMocks();
      tool.handlePointerMove(createMouseEvent({ clientX: 300, clientY: 300 }));
      tool.handlePointerUp(createMouseEvent());
      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
    });

    it('should stop watching the active tool', () => {
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      expect(unsubscribeFns).toHaveLength(1);
      expect(unsubscribeFns[0]).toHaveBeenCalledTimes(1);
      expect(activeToolListenerCount()).toBe(0);
    });

    it('should do nothing when not drawing', () => {
      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsChange).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
    });

    it('should not commit or emit a stroke that was discarded meanwhile', () => {
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 250 }));
      mockObjectsMap.discard('path-1');
      mockObjectsMap.update.mockClear();

      tool.handlePointerUp(createMouseEvent());

      expect(mockState.isDrawing).toBe(false);
      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsChange).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(activeToolListenerCount()).toBe(0);
    });

    it('should call stopUndoCapturing once at the end of the stroke', () => {
      // Regression: a brush stroke must close its undo step on pointerup so
      // that a long pointerdown→pause→pointermove→pointerup gesture results
      // in exactly one undo step (preventing the "ghost dot" bug).
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 250 }));

      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
    });

    it('should not call stopUndoCapturing when no stroke was active', () => {
      // No pointerdown — pointerup with isDrawing=false should not mark a boundary.
      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.stopUndoCapturing).not.toHaveBeenCalled();
    });
  });

  // ============================================
  // zIndex check on pointer up
  // ============================================

  describe('zIndex on pointer up', () => {
    it('should keep the zIndex when no other object took it', () => {
      addCommittedObject('rect-1', 2);
      addCommittedObject('rect-2', 3);
      strokeZIndex = 4;
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(4);
      expect(mockObjectsMap.filter).not.toHaveBeenCalled();
    });

    it('should move the stroke above an object that took its zIndex meanwhile', () => {
      strokeZIndex = 4;
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 250 }));

      // A collaborator's object arrives while the stroke is drawn.
      addCommittedObject('remote-rect', 4);

      tool.handlePointerUp(createMouseEvent());

      expect(lastUpdatedPath().zIndex).toBe(5);
      expect(committedSnapshots[0].zIndex).toBe(5);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([expect.objectContaining({ id: 'path-1', zIndex: 5 })]);
    });

    it('should move the stroke above the highest committed object on a tie', () => {
      strokeZIndex = 4;
      addCommittedObject('rect-1', 2);
      tool.handlePointerDown(createMouseEvent());
      addCommittedObject('remote-rect', 4);
      addCommittedObject('remote-ellipse', 9);

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(10);
    });

    it('should keep the zIndex when only an object with a higher zIndex exists', () => {
      strokeZIndex = 4;
      addCommittedObject('rect-1', 9);
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(4);
      expect(mockObjectsMap.filter).not.toHaveBeenCalled();
    });

    it('should keep the stroke below an object put above it while it was drawn', () => {
      strokeZIndex = 4;
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 250 }));

      // A collaborator saw the stroke and put an object above it.
      addCommittedObject('remote-rect', 5);

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(4);
      expect(storedObjects.get('remote-rect').zIndex).toBe(5);
    });

    it('should only count an exact tie', () => {
      strokeZIndex = 4;
      addCommittedObject('rect-1', 3.5);
      addCommittedObject('rect-2', 4.5);
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(4);
    });

    it('should never lower the zIndex', () => {
      strokeZIndex = 10;
      addCommittedObject('rect-1', 3);
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(10);
    });

    it('should never lower the zIndex on a tie', () => {
      strokeZIndex = 10;
      addCommittedObject('rect-1', 3);
      addCommittedObject('remote-rect', 10);
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(11);
    });

    it('should not count the stroke itself', () => {
      strokeZIndex = 4;
      addCommittedObject('rect-1', 2);
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 250 }));

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(4);
      expect(mockObjectsMap.some).toHaveBeenCalledTimes(1);
      const predicate = mockObjectsMap.some.mock.calls[0][0];
      expect(predicate({ id: 'path-1', zIndex: 4 })).toBe(false);
      expect(predicate({ id: 'rect-1', zIndex: 4 })).toBe(true);
      expect(mockObjectsMap.filter).not.toHaveBeenCalled();
    });

    it('should take the store\'s next zIndex on a tie, once', () => {
      strokeZIndex = 4;
      tool.handlePointerDown(createMouseEvent());
      addCommittedObject('remote-rect', 4);
      currentZIndexGetter.mockClear();

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(5);
      expect(currentZIndexGetter).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.filter).not.toHaveBeenCalled();
    });

    it('should not count a selection group with the same zIndex', () => {
      strokeZIndex = 4;
      tool.handlePointerDown(createMouseEvent());
      const selectionGroup = Object.create(UpmadeSelectionGroup.prototype);
      selectionGroup.id = 'selection-group';
      selectionGroup.zIndex = 4;
      storedObjects.set(selectionGroup.id, selectionGroup);

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(4);
    });

    it('should not count a selection box with the same zIndex', () => {
      strokeZIndex = 4;
      tool.handlePointerDown(createMouseEvent());
      const selectionBox = Object.create(UpmadeSelectionBox.prototype);
      selectionBox.id = 'selection-box';
      selectionBox.zIndex = 4;
      storedObjects.set(selectionBox.id, selectionBox);

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(4);
    });

    it('should ignore selection UI when moving the stroke on top', () => {
      strokeZIndex = 4;
      tool.handlePointerDown(createMouseEvent());
      addCommittedObject('remote-rect', 4);
      const selectionGroup = Object.create(UpmadeSelectionGroup.prototype);
      selectionGroup.id = 'selection-group';
      selectionGroup.zIndex = 99;
      storedObjects.set(selectionGroup.id, selectionGroup);

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(5);
    });

    it('should move the stroke above strokes collaborators are still drawing on a tie', () => {
      // store.currentZIndex counts collaborators' live strokes, which are not in the object map: on top means above them.
      strokeZIndex = 4;
      remotePendingZIndexes = [7];
      tool.handlePointerDown(createMouseEvent());
      addCommittedObject('remote-rect', 4);

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(8);
    });

    it('should keep the zIndex when only a stroke a collaborator is still drawing has it', () => {
      // Whoever commits second sees the other stroke in the object map and moves on top.
      strokeZIndex = 4;
      remotePendingZIndexes = [4];
      tool.handlePointerDown(createMouseEvent());
      currentZIndexGetter.mockClear();

      tool.handlePointerUp(createMouseEvent());

      expect(committedSnapshots[0].zIndex).toBe(4);
      expect(currentZIndexGetter).not.toHaveBeenCalled();
    });
  });

  // ============================================
  // handlePointerUp - Touch / Pen
  // ============================================

  describe('handlePointerUp (touch/pen)', () => {
    it('should mark path as completed for touch', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());

      tool.handlePointerUp(createTouchEvent());

      expect(mockCreatedPath.isCompleted).toBe(true);
      expect(mockObjectsMap.update).toHaveBeenCalledWith(mockCreatedPath);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([mockCreatedPath]);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(mockState.isDrawing).toBe(false);
    });

    it('should clear the active drawing object on touch pointer up', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());

      tool.handlePointerUp(createTouchEvent());

      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
    });

    it('should mark path as completed for pen', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createPenEvent());

      tool.handlePointerUp(createPenEvent());

      expect(mockCreatedPath.isCompleted).toBe(true);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
    });

    it('should do nothing when not drawing (touch)', () => {
      tool.handlePointerUp(createTouchEvent());

      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsChange).not.toHaveBeenCalled();
    });

    it('should not commit a stroke whose finger started a pinch', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());
      mockState.pointers.set(2, { clientX: 300, clientY: 400 });
      tool.handlePointerDown(createTouchEvent());
      // The viewport discards the stroke when the pinch starts.
      mockObjectsMap.discard('path-1');

      tool.handlePointerUp(createTouchEvent());
      tool.handlePointerUp(createTouchEvent());

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsChange).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(mockState.isDrawing).toBe(false);
    });
  });

  // ============================================
  // Interrupted strokes
  // ============================================

  describe('onDeactivate', () => {
    it('should finish an interrupted stroke', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10 }));
      const path = storedObjects.get('path-1');

      tool.onDeactivate();

      expect(path.isCompleted).toBe(true);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(committedSnapshots[0].points).toEqual([[10, 10], [30, 10]]);
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([path]);
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(mockState.isDrawing).toBe(false);
      expect(activeToolListenerCount()).toBe(0);
    });

    it('should finish an interrupted touch stroke', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());

      tool.onDeactivate();

      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(mockState.isDrawing).toBe(false);
    });

    it('should do nothing without a stroke', () => {
      tool.onDeactivate();

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).not.toHaveBeenCalled();
      expect(mockObjectsMap.stopUndoCapturing).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
    });

    it('should do nothing after the stroke was finished', () => {
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerUp(createMouseEvent());
      jest.clearAllMocks();

      tool.onDeactivate();

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.stopUndoCapturing).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
    });

    it('should not finish the stroke again on a later pointer up', () => {
      tool.handlePointerDown(createMouseEvent());
      tool.onDeactivate();

      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
    });

    it('should forget a discarded stroke without committing it', () => {
      tool.handlePointerDown(createMouseEvent());
      mockObjectsMap.discard('path-1');

      tool.onDeactivate();

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
      expect(mockState.isDrawing).toBe(false);
    });
  });

  describe('active tool change', () => {
    it('should finish the stroke when another tool becomes active', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10 }));
      const path = storedObjects.get('path-1');

      changeActiveTool({ name: 'selection' });

      expect(path.isCompleted).toBe(true);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([path]);
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(mockState.isDrawing).toBe(false);
    });

    it('should finish the stroke when the active tool is cleared', () => {
      tool.handlePointerDown(createMouseEvent());

      changeActiveTool(null);

      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
    });

    it('should not finish the stroke when the brush stays active', () => {
      tool.handlePointerDown(createMouseEvent());

      changeActiveTool(tool);

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.isPending('path-1')).toBe(true);
      expect(mockState.isDrawing).toBe(true);
      expect(activeToolListenerCount()).toBe(1);
    });

    it('should stop watching once the tool change finished the stroke', () => {
      tool.handlePointerDown(createMouseEvent());

      changeActiveTool({ name: 'selection' });

      expect(unsubscribeFns[0]).toHaveBeenCalledTimes(1);
      expect(activeToolListenerCount()).toBe(0);
    });

    it('should not finish the stroke twice when onDeactivate follows the tool change', () => {
      tool.handlePointerDown(createMouseEvent());

      changeActiveTool({ name: 'selection' });
      tool.onDeactivate();
      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
    });

    it('should not finish the stroke twice when the tool change follows onDeactivate', () => {
      tool.handlePointerDown(createMouseEvent());

      tool.onDeactivate();
      changeActiveTool({ name: 'selection' });

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
    });

    it('should not react to tool changes after pointer up', () => {
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerUp(createMouseEvent());
      jest.clearAllMocks();

      changeActiveTool({ name: 'selection' });

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).not.toHaveBeenCalled();
      expect(mockObjectsMap.stopUndoCapturing).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
    });

    it('should watch again for the next stroke', () => {
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerUp(createMouseEvent());
      tool.handlePointerDown(createMouseEvent());

      expect(activeToolListenerCount()).toBe(1);

      changeActiveTool({ name: 'selection' });

      expect(mockObjectsMap.commit.mock.calls).toEqual([['path-1'], ['path-2']]);
      expect(activeToolListenerCount()).toBe(0);
    });
  });

  describe('missed release (mouse)', () => {
    it('should finish the stroke on a mouse move without a pressed button', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10, buttons: 1 }));
      const path = storedObjects.get('path-1');
      mockObjectsMap.update.mockClear();

      // The release went elsewhere, e.g. outside the window.
      tool.handlePointerMove(createMouseEvent({ clientX: 60, clientY: 10, buttons: 0 }));

      expect(path.isCompleted).toBe(true);
      expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.update).toHaveBeenCalledWith(path);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(committedSnapshots[0].points).toEqual([[10, 10], [30, 10]]);
      expect(mockObjectsMap.isPending('path-1')).toBe(false);
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([path]);
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(mockState.isDrawing).toBe(false);
      expect(activeToolListenerCount()).toBe(0);
    });

    it('should do nothing on further moves after the missed release', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 60, clientY: 10, buttons: 0 }));
      mockObjectsMap.update.mockClear();
      mockObjectsMap.setActiveDrawingObject.mockClear();

      tool.handlePointerMove(createMouseEvent({ clientX: 90, clientY: 10, buttons: 0 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 120, clientY: 10, buttons: 1 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 150, clientY: 10 }));
      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).not.toHaveBeenCalled();
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(storedObjects.get('path-1').points).toEqual([[10, 10]]);
    });

    it('should not finish the stroke when buttons is undefined', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));

      tool.handlePointerMove(createMouseEvent({ clientX: 60, clientY: 10, buttons: undefined }));

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.isPending('path-1')).toBe(true);
      expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
      expect(storedObjects.get('path-1').points).toEqual([[10, 10], [60, 10]]);
      expect(mockState.isDrawing).toBe(true);
      expect(activeToolListenerCount()).toBe(1);
    });

    it('should extend the stroke while the button is pressed', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));

      tool.handlePointerMove(createMouseEvent({ clientX: 60, clientY: 10, buttons: 1 }));

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(storedObjects.get('path-1').points).toEqual([[10, 10], [60, 10]]);
      expect(mockState.isDrawing).toBe(true);
    });

    it('should do nothing without a stroke', () => {
      tool.handlePointerMove(createMouseEvent({ clientX: 60, clientY: 10, buttons: 0 }));

      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).not.toHaveBeenCalled();
      expect(mockObjectsMap.stopUndoCapturing).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
    });

    it('should forget a stroke that was discarded meanwhile', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      mockObjectsMap.discard('path-1');

      tool.handlePointerMove(createMouseEvent({ clientX: 60, clientY: 10, buttons: 0 }));

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(mockState.isDrawing).toBe(false);
    });
  });

  describe('missed release (pen) and other pointer types', () => {
    it('should finish a pen stroke on a pen move without a pressed button', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createPenEvent());
      mockState.pointers.set(1, { clientX: 70, clientY: 60 });
      tool.handlePointerMove(createPenEvent({ buttons: 1 }));

      // The pen was lifted elsewhere, e.g. outside the window.
      mockState.pointers.set(1, { clientX: 90, clientY: 60 });
      tool.handlePointerMove(createPenEvent({ buttons: 0 }));

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(committedSnapshots[0].points).toEqual([[50, 60], [70, 60]]);
      expect(mockState.isDrawing).toBe(false);
      expect(activeToolListenerCount()).toBe(0);
    });

    it('should not finish a touch stroke on a touch move without buttons', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());

      mockState.pointers.set(1, { clientX: 70, clientY: 60 });
      tool.handlePointerMove(createTouchEvent({ buttons: 0 }));

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(storedObjects.get('path-1').points).toEqual([[50, 60], [70, 60]]);
      expect(mockState.isDrawing).toBe(true);
    });

    it('should neither finish nor extend a pen stroke on mouse moves', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createPenEvent());
      mockObjectsMap.update.mockClear();

      // A mouse hovering over the canvas while the pen draws.
      tool.handlePointerMove(createMouseEvent({ clientX: 300, clientY: 300, buttons: 0 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 320, clientY: 300, buttons: 1 }));

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockState.isDrawing).toBe(true);

      mockState.pointers.set(1, { clientX: 70, clientY: 60 });
      tool.handlePointerMove(createPenEvent({ buttons: 1 }));
      expect(storedObjects.get('path-1').points).toEqual([[50, 60], [70, 60]]);
    });

    it('should neither finish nor extend a touch stroke on mouse moves', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());
      mockObjectsMap.update.mockClear();

      tool.handlePointerMove(createMouseEvent({ clientX: 300, clientY: 300, buttons: 0 }));

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockState.isDrawing).toBe(true);
    });

    it('should neither finish nor extend a mouse stroke on pen or touch moves', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      mockObjectsMap.update.mockClear();
      mockState.pointers.set(1, { clientX: 300, clientY: 300 });

      tool.handlePointerMove(createPenEvent({ buttons: 0 }));
      tool.handlePointerMove(createTouchEvent({ buttons: 0 }));
      tool.handlePointerMove(createPenEvent({ buttons: 1 }));

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.update).not.toHaveBeenCalled();
      expect(mockState.isDrawing).toBe(true);

      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10, buttons: 1 }));
      expect(storedObjects.get('path-1').points).toEqual([[10, 10], [30, 10]]);
    });
  });

  describe('object map destroyed mid-stroke', () => {
    it('should finish the stroke before the object map is destroyed', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10, buttons: 1 }));
      expect(beforeDestroyCallbacks.size).toBe(1);

      beforeDestroyCallbacks.forEach(callback => callback());

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(committedSnapshots[0].points).toEqual([[10, 10], [30, 10]]);
      expect(committedSnapshots[0].isCompleted).toBe(true);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(mockState.isDrawing).toBe(false);
      expect(beforeDestroyCallbacks.size).toBe(0);
    });

    it('should stop watching the object map once the stroke is finished', () => {
      tool.handlePointerDown(createMouseEvent());
      expect(beforeDestroyCallbacks.size).toBe(1);

      tool.handlePointerUp(createMouseEvent());

      expect(beforeDestroyCallbacks.size).toBe(0);
    });

    it('should watch the object map of each stroke once', () => {
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerUp(createMouseEvent());
      tool.handlePointerDown(createMouseEvent());

      expect(mockObjectsMap.onBeforeDestroy).toHaveBeenCalledTimes(2);
      expect(beforeDestroyCallbacks.size).toBe(1);
    });

    it('should draw with an object map that has no before-destroy callbacks', () => {
      delete mockObjectsMap.onBeforeDestroy;

      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerUp(createMouseEvent());

      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(mockState.isDrawing).toBe(false);
    });
  });

  describe('page hidden or closed mid-stroke', () => {
    const originalVisibilityState = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let windowAddSpy: jest.SpyInstance;
    let windowRemoveSpy: jest.SpyInstance;
    let documentAddSpy: jest.SpyInstance;
    let documentRemoveSpy: jest.SpyInstance;

    const setVisibilityState = (value: string) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
    };

    const dispatchPageHide = () => window.dispatchEvent(new Event('pagehide'));

    const dispatchVisibilityChange = (visibilityState: string) => {
      setVisibilityState(visibilityState);
      document.dispatchEvent(new Event('visibilitychange'));
    };

    const calls = (spy: jest.SpyInstance, type: string) => spy.mock.calls.filter(([eventType]) => eventType === type);

    beforeEach(() => {
      windowAddSpy = jest.spyOn(window, 'addEventListener');
      windowRemoveSpy = jest.spyOn(window, 'removeEventListener');
      documentAddSpy = jest.spyOn(document, 'addEventListener');
      documentRemoveSpy = jest.spyOn(document, 'removeEventListener');
    });

    afterEach(() => {
      windowAddSpy.mockRestore();
      windowRemoveSpy.mockRestore();
      documentAddSpy.mockRestore();
      documentRemoveSpy.mockRestore();
      if (originalVisibilityState) {
        Object.defineProperty(document, 'visibilityState', originalVisibilityState);
      } else {
        delete (document as any).visibilityState;
      }
    });

    it('should finish the stroke on pagehide', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10 }));
      const path = storedObjects.get('path-1');

      dispatchPageHide();

      expect(path.isCompleted).toBe(true);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(committedSnapshots[0].points).toEqual([[10, 10], [30, 10]]);
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([path]);
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(mockState.isDrawing).toBe(false);
      expect(activeToolListenerCount()).toBe(0);
    });

    it('should finish a touch stroke on pagehide', () => {
      mockState.pointers.set(1, { clientX: 50, clientY: 60 });
      tool.handlePointerDown(createTouchEvent());

      dispatchPageHide();

      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(mockState.isDrawing).toBe(false);
    });

    it('should finish the stroke on pagehide whatever the visibility state', () => {
      setVisibilityState('visible');
      tool.handlePointerDown(createMouseEvent());

      dispatchPageHide();

      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
    });

    it('should finish the stroke when the document becomes hidden', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 10 }));
      const path = storedObjects.get('path-1');

      dispatchVisibilityChange('hidden');

      expect(path.isCompleted).toBe(true);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
      expect(committedSnapshots[0].points).toEqual([[10, 10], [30, 10]]);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledWith([path]);
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(mockState.isDrawing).toBe(false);
    });

    it('should not finish the stroke when the document becomes visible', () => {
      tool.handlePointerDown(createMouseEvent());

      dispatchVisibilityChange('visible');

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.isPending('path-1')).toBe(true);
      expect(mockState.isDrawing).toBe(true);
      expect(calls(windowRemoveSpy, 'pagehide')).toHaveLength(0);
      expect(calls(documentRemoveSpy, 'visibilitychange')).toHaveLength(0);

      // Still watched: hiding the document later finishes it.
      dispatchVisibilityChange('hidden');

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledWith('path-1');
    });

    it('should do nothing without a stroke', () => {
      dispatchPageHide();
      dispatchVisibilityChange('hidden');

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).not.toHaveBeenCalled();
      expect(mockObjectsMap.stopUndoCapturing).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
    });

    it('should forget a stroke that was discarded meanwhile', () => {
      tool.handlePointerDown(createMouseEvent());
      mockObjectsMap.discard('path-1');

      dispatchPageHide();

      expect(mockObjectsMap.commit).not.toHaveBeenCalled();
      expect(mockCore.engine.emitObjectsAdded).not.toHaveBeenCalled();
      expect(mockObjectsMap.setActiveDrawingObject).toHaveBeenLastCalledWith(null);
      expect(mockState.isDrawing).toBe(false);
    });

    it('should listen only while a stroke is drawn', () => {
      expect(calls(windowAddSpy, 'pagehide')).toHaveLength(0);
      expect(calls(documentAddSpy, 'visibilitychange')).toHaveLength(0);

      tool.handlePointerDown(createMouseEvent());

      expect(calls(windowAddSpy, 'pagehide')).toHaveLength(1);
      expect(calls(documentAddSpy, 'visibilitychange')).toHaveLength(1);
    });

    it('should remove the listeners once the stroke finished', () => {
      tool.handlePointerDown(createMouseEvent());
      const [, pageHideListener] = calls(windowAddSpy, 'pagehide')[0];
      const [, visibilityChangeListener] = calls(documentAddSpy, 'visibilitychange')[0];

      tool.handlePointerUp(createMouseEvent());

      expect(windowRemoveSpy).toHaveBeenCalledWith('pagehide', pageHideListener);
      expect(documentRemoveSpy).toHaveBeenCalledWith('visibilitychange', visibilityChangeListener);

      mockObjectsMap.setActiveDrawingObject.mockClear();
      dispatchPageHide();
      dispatchVisibilityChange('hidden');

      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.setActiveDrawingObject).not.toHaveBeenCalled();
    });

    it('should remove the listeners once pagehide finished the stroke', () => {
      tool.handlePointerDown(createMouseEvent());
      const [, visibilityChangeListener] = calls(documentAddSpy, 'visibilitychange')[0];

      dispatchPageHide();
      dispatchPageHide();
      dispatchVisibilityChange('hidden');

      expect(documentRemoveSpy).toHaveBeenCalledWith('visibilitychange', visibilityChangeListener);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
    });

    it('should remove the listeners once a tool change finished the stroke', () => {
      tool.handlePointerDown(createMouseEvent());

      changeActiveTool({ name: 'selection' });
      dispatchPageHide();
      dispatchVisibilityChange('hidden');

      expect(calls(windowRemoveSpy, 'pagehide')).toHaveLength(1);
      expect(calls(documentRemoveSpy, 'visibilitychange')).toHaveLength(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
    });

    it('should remove the listeners once a missed release finished the stroke', () => {
      tool.handlePointerDown(createMouseEvent());

      tool.handlePointerMove(createMouseEvent({ clientX: 60, clientY: 10, buttons: 0 }));
      dispatchPageHide();
      dispatchVisibilityChange('hidden');

      expect(calls(windowRemoveSpy, 'pagehide')).toHaveLength(1);
      expect(calls(documentRemoveSpy, 'visibilitychange')).toHaveLength(1);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
    });

    it('should listen again for the next stroke', () => {
      tool.handlePointerDown(createMouseEvent());
      tool.handlePointerUp(createMouseEvent());
      tool.handlePointerDown(createMouseEvent());

      expect(calls(windowAddSpy, 'pagehide')).toHaveLength(2);
      expect(calls(documentAddSpy, 'visibilitychange')).toHaveLength(2);

      dispatchPageHide();

      expect(mockObjectsMap.commit.mock.calls).toEqual([['path-1'], ['path-2']]);
      expect(mockState.isDrawing).toBe(false);
    });

    it('should listen again for the next stroke after the document was hidden', () => {
      tool.handlePointerDown(createMouseEvent());
      dispatchVisibilityChange('hidden');
      setVisibilityState('visible');
      tool.handlePointerDown(createMouseEvent());

      dispatchVisibilityChange('hidden');

      expect(mockObjectsMap.commit.mock.calls).toEqual([['path-1'], ['path-2']]);
    });

    it('should keep one set of listeners when a stroke starts before the previous one finished', () => {
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 10 }));
      // No pointer up for the first stroke.
      tool.handlePointerDown(createMouseEvent({ clientX: 100, clientY: 100 }));

      expect(calls(windowAddSpy, 'pagehide')).toHaveLength(2);
      expect(calls(windowRemoveSpy, 'pagehide')).toHaveLength(1);
      expect(calls(documentAddSpy, 'visibilitychange')).toHaveLength(2);
      expect(calls(documentRemoveSpy, 'visibilitychange')).toHaveLength(1);

      dispatchPageHide();
      dispatchPageHide();

      expect(mockObjectsMap.commit.mock.calls).toEqual([['path-1'], ['path-2']]);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(2);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(2);
    });
  });

  // ============================================
  // Full drawing flow
  // ============================================

  describe('full drawing flow', () => {
    it('should complete a full mouse draw cycle', () => {
      // 1. Pointer down - start drawing
      tool.handlePointerDown(createMouseEvent({ clientX: 10, clientY: 20 }));
      expect(mockState.isDrawing).toBe(true);
      expect(mockObjectsMap.insert).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.insert).toHaveBeenCalledWith(mockCreatedPath, { pending: true });

      // 2. Pointer move - extend path
      tool.handlePointerMove(createMouseEvent({ clientX: 30, clientY: 40 }));
      expect(mockObjectsMap.update).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.commit).not.toHaveBeenCalled();

      // 3. Pointer up - finish drawing
      tool.handlePointerUp(createMouseEvent());
      const path = storedObjects.get('path-1');
      expect(mockState.isDrawing).toBe(false);
      expect(path.isCompleted).toBe(true);
      expect(path.points).toEqual([[10, 20], [30, 40]]);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.isPending('path-1')).toBe(false);
      expect(mockCore.engine.emitObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(mockObjectsMap.stopUndoCapturing).toHaveBeenCalledTimes(1);
    });

    it('should complete a full touch draw cycle', () => {
      // 1. Pointer down
      mockState.pointers.set(1, { clientX: 10, clientY: 20 });
      tool.handlePointerDown(createTouchEvent());
      expect(mockState.isDrawing).toBe(true);

      // 2. Pointer move
      mockState.pointers.clear();
      mockState.pointers.set(1, { clientX: 30, clientY: 40 });
      tool.handlePointerMove(createTouchEvent());
      expect(mockObjectsMap.update).toHaveBeenCalled();

      // 3. Pointer up
      tool.handlePointerUp(createTouchEvent());
      const path = storedObjects.get('path-1');
      expect(mockState.isDrawing).toBe(false);
      expect(path.isCompleted).toBe(true);
      expect(path.points).toEqual([[10, 20], [30, 40]]);
      expect(mockObjectsMap.commit).toHaveBeenCalledTimes(1);
      expect(mockCore.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
    });
  });
});
