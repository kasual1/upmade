/** Tasks queued for Stencil's write phase; `flushWrites()` runs them like the next frame would. */
const mockWrites: Array<() => void> = [];
jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  writeTask: (task: () => void) => mockWrites.push(task),
}));
const flushWrites = () => mockWrites.splice(0).forEach(task => task());

class MockUpmadePath { }
class MockUpmadeLine { }
class MockUpmadeShape { }
class MockUpmadeSelectionGroup { }

jest.mock('@upmade/core/src/classes/objects/path.class', () => ({
  UpmadePath: MockUpmadePath,
}));
jest.mock('@upmade/core/src/classes/objects/line.class', () => ({
  UpmadeLine: MockUpmadeLine,
}));
jest.mock('@upmade/core/src/classes/objects/shape.class', () => ({
  UpmadeShape: MockUpmadeShape,
}));
jest.mock('@upmade/core/src/classes/objects/selection-group.class', () => ({
  UpmadeSelectionGroup: MockUpmadeSelectionGroup,
}));

import { UpmadeAwarenessCursors } from './upmade-awareness-cursors';
import { UpmadeCore, UpmadeViewportOverlayHelper } from '@upmade/core';

describe('UpmadeAwarenessCursors', () => {
  let component: UpmadeAwarenessCursors;
  let mockCore: UpmadeCore;

  const createMockCore = (overrides: Partial<{
    scale: number;
    translateX: number;
    translateY: number;
    viewportWidth: number;
    viewportHeight: number;
    localClientId: number | null;
  }> = {}) => {
    const defaults = {
      scale: 1,
      translateX: 0,
      translateY: 0,
      viewportWidth: 1000,
      viewportHeight: 800,
      localClientId: 1,
    };
    const config = { ...defaults, ...overrides };

    return {
      store: {
        state: {
          scale: config.scale,
          translateX: config.translateX,
          translateY: config.translateY,
          viewportWidth: config.viewportWidth,
          viewportHeight: config.viewportHeight,
        },
        objects: {
          hasAwareness: true,
          localClientId: config.localClientId,
          onAwarenessChange: jest.fn(),
          onObjectsChange: jest.fn(),
          findById: jest.fn(),
          findRemotePendingById: jest.fn(),
          isRemotePendingTruncated: jest.fn().mockReturnValue(false),
        },
      },
    } as unknown as UpmadeCore;
  };

  const createAwarenessStates = (entries: Array<{
    clientId: number;
    user?: { id: string; name: string; color: string };
    cursor?: { x: number; y: number } | null;
    activeObjectId?: string | null;
  }>): Map<number, Record<string, unknown>> => {
    const map = new Map<number, Record<string, unknown>>();
    for (const entry of entries) {
      map.set(entry.clientId, {
        user: entry.user,
        cursor: entry.cursor ?? null,
        activeObjectId: entry.activeObjectId ?? null,
      });
    }
    return map;
  };

  beforeEach(() => {
    mockCore = createMockCore();
    component = new UpmadeAwarenessCursors();
    component.core = mockCore;
    component.showEdgeIndicators = true;
    component.edgeIndicatorPadding = 40;
  });

  afterEach(() => {
    component.disconnectedCallback();
    mockWrites.length = 0;
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  describe('componentDidLoad', () => {
    it('should subscribe to awareness changes', () => {
      component.componentDidLoad();

      expect(mockCore.store.objects.onAwarenessChange).toHaveBeenCalledTimes(1);
      expect(mockCore.store.objects.onAwarenessChange).toHaveBeenCalledWith(expect.any(Function));
    });
  });

  describe('handleAwarenessChange', () => {
    it('should exclude local client cursor', () => {
      component.componentDidLoad();

      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
      const states = createAwarenessStates([
        { clientId: 1, user: { id: 'self', name: 'Me', color: '#ff0000' }, cursor: { x: 100, y: 100 } },
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 200, y: 200 } },
      ]);

      callback(states);

      expect(component.remoteCursors.size).toBe(1);
      expect(component.remoteCursors.has(1)).toBe(false);
      expect(component.remoteCursors.has(2)).toBe(true);
    });

    it('should skip entries without user data', () => {
      component.componentDidLoad();

      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
      const states = createAwarenessStates([
        { clientId: 2, cursor: { x: 200, y: 200 } },
      ]);

      callback(states);

      expect(component.remoteCursors.size).toBe(0);
    });

    it('should store remote cursors with null cursor position', () => {
      component.componentDidLoad();

      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
      const states = createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: null },
      ]);

      callback(states);

      expect(component.remoteCursors.size).toBe(1);
      expect(component.remoteCursors.get(2)?.cursor).toBeNull();
    });

    it('should remove cursors for disconnected clients', () => {
      component.componentDidLoad();

      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];

      // First update with two clients
      callback(createAwarenessStates([
        { clientId: 2, user: { id: 'a', name: 'Alice', color: '#ff0000' }, cursor: { x: 100, y: 100 } },
        { clientId: 3, user: { id: 'b', name: 'Bob', color: '#00ff00' }, cursor: { x: 200, y: 200 } },
      ]));

      expect(component.remoteCursors.size).toBe(2);

      // Second update without client 3
      callback(createAwarenessStates([
        { clientId: 2, user: { id: 'a', name: 'Alice', color: '#ff0000' }, cursor: { x: 150, y: 150 } },
      ]));

      expect(component.remoteCursors.size).toBe(1);
      expect(component.remoteCursors.has(3)).toBe(false);
    });
  });

  describe('stale cursor cleanup', () => {
    it('should remove cursors older than 30 seconds', () => {
      jest.useFakeTimers();
      component.componentDidLoad();

      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
      callback(createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 100, y: 100 } },
      ]));

      expect(component.remoteCursors.size).toBe(1);

      // Advance past the remove threshold (30s) + cleanup interval (3s)
      jest.advanceTimersByTime(33_000);

      expect(component.remoteCursors.size).toBe(0);
    });
  });

  describe('worldToScreen', () => {
    it('should project world coordinates to screen coordinates at scale 1', () => {
      const result = (component as any).worldToScreen(100, 200);

      expect(result).toEqual({ x: 100, y: 200 });
    });

    it('should apply scale and translation', () => {
      mockCore = createMockCore({ scale: 2, translateX: 50, translateY: 100 });
      component.core = mockCore;

      const result = (component as any).worldToScreen(100, 200);

      expect(result).toEqual({ x: 250, y: 500 });
    });

    it('should handle negative translations (panned right/down)', () => {
      mockCore = createMockCore({ scale: 1, translateX: -200, translateY: -300 });
      component.core = mockCore;

      const result = (component as any).worldToScreen(100, 200);

      expect(result).toEqual({ x: -100, y: -100 });
    });
  });

  describe('isInViewport', () => {
    it('should return true for coordinates inside viewport', () => {
      const result = (component as any).isInViewport(500, 400);

      expect(result).toBe(true);
    });

    it('should return true for coordinates at viewport origin', () => {
      const result = (component as any).isInViewport(0, 0);

      expect(result).toBe(true);
    });

    it('should return true for coordinates at viewport edge', () => {
      const result = (component as any).isInViewport(1000, 800);

      expect(result).toBe(true);
    });

    it('should return false for coordinates outside viewport', () => {
      expect((component as any).isInViewport(-1, 400)).toBe(false);
      expect((component as any).isInViewport(500, -1)).toBe(false);
      expect((component as any).isInViewport(1001, 400)).toBe(false);
      expect((component as any).isInViewport(500, 801)).toBe(false);
    });
  });

  describe('clampToEdge', () => {
    it('should clamp coordinates to left edge', () => {
      const result = UpmadeViewportOverlayHelper.clampToEdge(component.core.store.state, -100, 400, component.edgeIndicatorPadding);

      expect(result.x).toBe(40); // edgeIndicatorPadding
      expect(result.y).toBe(400);
    });

    it('should clamp coordinates to top edge', () => {
      const result = UpmadeViewportOverlayHelper.clampToEdge(component.core.store.state, 500, -200, component.edgeIndicatorPadding);

      expect(result.x).toBe(500);
      expect(result.y).toBe(40);
    });

    it('should clamp coordinates to right edge', () => {
      const result = UpmadeViewportOverlayHelper.clampToEdge(component.core.store.state, 1500, 400, component.edgeIndicatorPadding);

      expect(result.x).toBe(960); // viewportWidth - padding
      expect(result.y).toBe(400);
    });

    it('should clamp coordinates to bottom edge', () => {
      const result = UpmadeViewportOverlayHelper.clampToEdge(component.core.store.state, 500, 1200, component.edgeIndicatorPadding);

      expect(result.x).toBe(500);
      expect(result.y).toBe(760); // viewportHeight - padding
    });

    it('should compute correct angle for off-screen cursor', () => {
      // Cursor far to the right: angle should be ~0 (pointing right)
      const result = UpmadeViewportOverlayHelper.clampToEdge(component.core.store.state, 2000, 400, component.edgeIndicatorPadding);

      expect(result.angle).toBeCloseTo(0, 1);
    });

    it('should compute correct angle for cursor below viewport', () => {
      // Cursor far below: angle should be ~π/2 (pointing down)
      const result = UpmadeViewportOverlayHelper.clampToEdge(component.core.store.state, 500, 2000, component.edgeIndicatorPadding);

      expect(result.angle).toBeCloseTo(Math.PI / 2, 1);
    });
  });

  describe('getInitials', () => {
    it('should return two initials for full name', () => {
      expect(UpmadeViewportOverlayHelper.getInitials('John Doe')).toBe('JD');
    });

    it('should return single initial for single name', () => {
      expect(UpmadeViewportOverlayHelper.getInitials('Alice')).toBe('A');
    });

    it('should use first and last for multi-part names', () => {
      expect(UpmadeViewportOverlayHelper.getInitials('John Michael Doe')).toBe('JD');
    });

    it('should handle empty string', () => {
      expect(UpmadeViewportOverlayHelper.getInitials('?')).toBe('?');
    });

    it('should uppercase initials', () => {
      expect(UpmadeViewportOverlayHelper.getInitials('john doe')).toBe('JD');
    });
  });

  describe('disconnectedCallback', () => {
    it('should clear cleanup interval', () => {
      jest.useFakeTimers();
      const clearIntervalSpy = jest.spyOn(global, 'clearInterval');

      component.componentDidLoad();
      component.disconnectedCallback();

      expect(clearIntervalSpy).toHaveBeenCalled();
    });
  });

  describe('componentDidLoad - objects change subscription', () => {
    it('should subscribe to objects changes', () => {
      component.componentDidLoad();

      expect(mockCore.store.objects.onObjectsChange).toHaveBeenCalledTimes(1);
      expect(mockCore.store.objects.onObjectsChange).toHaveBeenCalledWith(expect.any(Function));
    });
  });

  describe('handleAwarenessChange - activeObjectId', () => {
    it('should store activeObjectId from awareness state', () => {
      component.componentDidLoad();

      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
      const states = createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 200, y: 200 }, activeObjectId: 'path-42' },
      ]);

      callback(states);

      expect(component.remoteCursors.get(2)?.activeObjectId).toBe('path-42');
    });

    it('should store null activeObjectId when not set', () => {
      component.componentDidLoad();

      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
      const states = createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 200, y: 200 } },
      ]);

      callback(states);

      expect(component.remoteCursors.get(2)?.activeObjectId).toBeNull();
    });
  });

  describe('getActiveObjectTip', () => {
    it('should return null when object is not found', () => {
      (mockCore.store.objects.findById as jest.Mock).mockReturnValue(undefined);

      const result = (component as any).getActiveObjectTip('nonexistent-id');

      expect(result).toBeNull();
    });

    it('should return world coords for an UpmadePath last point', () => {
      const mockPath = Object.create(MockUpmadePath.prototype);
      Object.assign(mockPath, {
        points: [[10, 20], [30, 40]],
        x: 5,
        y: 10,
        translateX: 100,
        translateY: 200,
        scale: 2,
        isCompleted: false,
      });
      (mockCore.store.objects.findById as jest.Mock).mockReturnValue(mockPath);

      const result = (component as any).getActiveObjectTip('path-1');

      expect(result).toEqual({
        x: (30 - 5) / 2 + 100,
        y: (40 - 10) / 2 + 200,
      });
    });

    it('should return null for a completed UpmadePath', () => {
      const mockPath = Object.create(MockUpmadePath.prototype);
      Object.assign(mockPath, {
        points: [[10, 20]],
        translateX: 0,
        translateY: 0,
        scale: 1,
        isCompleted: true,
      });
      (mockCore.store.objects.findById as jest.Mock).mockReturnValue(mockPath);

      const result = (component as any).getActiveObjectTip('path-1');

      expect(result).toBeNull();
    });

    it('should return world coords for an UpmadeLine end point', () => {
      const mockLine = Object.create(MockUpmadeLine.prototype);
      Object.assign(mockLine, {
        __class__: 'UpmadeLine',
        endX: 50,
        endY: 60,
        x: 5,
        y: 10,
        translateX: 10,
        translateY: 20,
        scale: 2,
        isCompleted: false,
      });
      (mockCore.store.objects.findById as jest.Mock).mockReturnValue(mockLine);

      const result = (component as any).getActiveObjectTip('line-1');

      expect(result).toEqual({
        x: (50 - 5) / 2 + 10,
        y: (60 - 10) / 2 + 20,
      });
    });

    it('should return null for a completed UpmadeLine', () => {
      const mockLine = Object.create(MockUpmadeLine.prototype);
      Object.assign(mockLine, {
        __class__: 'UpmadeLine',
        endX: 50,
        endY: 60,
        translateX: 0,
        translateY: 0,
        scale: 1,
        isCompleted: true,
      });
      (mockCore.store.objects.findById as jest.Mock).mockReturnValue(mockLine);

      const result = (component as any).getActiveObjectTip('line-1');

      expect(result).toBeNull();
    });

    it('should return null for an UpmadeShape (falls back to awareness cursor)', () => {
      const mockShape = Object.create(MockUpmadeShape.prototype);
      Object.assign(mockShape, {
        x: 10,
        y: 20,
        width: 100,
        height: 50,
        scale: 2,
        translateX: 300,
        translateY: 400,
      });
      (mockCore.store.objects.findById as jest.Mock).mockReturnValue(mockShape);

      const result = (component as any).getActiveObjectTip('shape-1');

      expect(result).toBeNull();
    });

    it('should return null for an unrecognized object type', () => {
      (mockCore.store.objects.findById as jest.Mock).mockReturnValue({ id: 'unknown', type: 'custom' });

      const result = (component as any).getActiveObjectTip('unknown');

      expect(result).toBeNull();
    });

    describe('for a stroke a collaborator is drawing, which only awareness shares', () => {
      const createDrawingPath = (lastPoint: [number, number]) => {
        const mockPath = Object.create(MockUpmadePath.prototype);
        Object.assign(mockPath, {
          points: [[10, 20], lastPoint],
          x: 5,
          y: 10,
          translateX: 100,
          translateY: 200,
          scale: 2,
          isCompleted: false,
        });
        return mockPath;
      };

      /** Renders collaborator 2 drawing `path-1` with their shared pointer at (400, 300), and returns their cursor. */
      const renderDrawingCollaborator = () => {
        (mockCore.store.objects as any).filter = jest.fn(() => []);
        component.componentDidLoad();
        const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
        callback(createAwarenessStates([
          { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 400, y: 300 }, activeObjectId: 'path-1' },
        ]));

        const host = component.render() as any;
        const cursor = (host.$children$ ?? []).flat(Infinity).find((node: any) => node?.$key$ === 'cursor-2');
        const classes = cursor.$attrs$.class;
        return {
          transform: cursor.$attrs$.style.transform as string,
          tracksObject: typeof classes === 'string' ? classes.split(/\s+/).includes('tracking-object') : !!classes['tracking-object'],
        };
      };

      it('should return world coords for its last point', () => {
        (mockCore.store.objects.findById as jest.Mock).mockReturnValue(undefined);
        (mockCore.store.objects.findRemotePendingById as jest.Mock).mockReturnValue(createDrawingPath([30, 40]));

        const result = (component as any).getActiveObjectTip('path-1');

        expect(mockCore.store.objects.findRemotePendingById).toHaveBeenCalledWith('path-1');
        expect(result).toEqual({
          x: (30 - 5) / 2 + 100,
          y: (40 - 10) / 2 + 200,
        });
      });

      it('should return world coords for its last point while all its points are shared', () => {
        (mockCore.store.objects.findById as jest.Mock).mockReturnValue(undefined);
        (mockCore.store.objects.findRemotePendingById as jest.Mock).mockReturnValue(createDrawingPath([30, 40]));
        (mockCore.store.objects.isRemotePendingTruncated as jest.Mock).mockReturnValue(false);

        const result = (component as any).getActiveObjectTip('path-1');

        expect(mockCore.store.objects.isRemotePendingTruncated).toHaveBeenCalledWith('path-1');
        expect(result).toEqual({
          x: (30 - 5) / 2 + 100,
          y: (40 - 10) / 2 + 200,
        });
      });

      it('should prefer the workspace object once the stroke is committed', () => {
        (mockCore.store.objects.findById as jest.Mock).mockReturnValue(createDrawingPath([30, 40]));
        (mockCore.store.objects.findRemotePendingById as jest.Mock).mockReturnValue(createDrawingPath([90, 90]));

        const result = (component as any).getActiveObjectTip('path-1');

        expect(result).toEqual({
          x: (30 - 5) / 2 + 100,
          y: (40 - 10) / 2 + 200,
        });
        expect(mockCore.store.objects.findRemotePendingById).not.toHaveBeenCalled();
      });

      it('should return null when neither has the object', () => {
        (mockCore.store.objects.findById as jest.Mock).mockReturnValue(undefined);
        (mockCore.store.objects.findRemotePendingById as jest.Mock).mockReturnValue(undefined);

        expect((component as any).getActiveObjectTip('path-1')).toBeNull();
      });

      it('should draw the collaborator\'s cursor at the tip of the stroke', () => {
        (mockCore.store.objects.findById as jest.Mock).mockReturnValue(undefined);
        (mockCore.store.objects.findRemotePendingById as jest.Mock).mockImplementation((id: string) => (id === 'path-1' ? createDrawingPath([30, 40]) : undefined));

        const cursor = renderDrawingCollaborator();

        expect(cursor.transform).toBe(`translate(${(30 - 5) / 2 + 100}px, ${(40 - 10) / 2 + 200}px)`);
        expect(cursor.tracksObject).toBe(true);
      });

      describe('when only its first points are shared', () => {
        beforeEach(() => {
          (mockCore.store.objects.findById as jest.Mock).mockReturnValue(undefined);
          (mockCore.store.objects.findRemotePendingById as jest.Mock).mockImplementation((id: string) => (id === 'path-1' ? createDrawingPath([30, 40]) : undefined));
          (mockCore.store.objects.isRemotePendingTruncated as jest.Mock).mockImplementation((id: string) => id === 'path-1');
        });

        it('should return null, as the end of the shared points is not where the collaborator\'s pointer is', () => {
          const result = (component as any).getActiveObjectTip('path-1');

          expect(mockCore.store.objects.isRemotePendingTruncated).toHaveBeenCalledWith('path-1');
          expect(result).toBeNull();
        });

        it('should draw the collaborator\'s cursor at their shared pointer', () => {
          const cursor = renderDrawingCollaborator();

          expect(cursor.transform).toBe('translate(400px, 300px)');
          expect(cursor.tracksObject).toBe(false);
        });

        it('should still prefer the workspace object once the stroke is committed', () => {
          (mockCore.store.objects.findById as jest.Mock).mockReturnValue(createDrawingPath([50, 60]));

          const result = (component as any).getActiveObjectTip('path-1');

          expect(result).toEqual({
            x: (50 - 5) / 2 + 100,
            y: (60 - 10) / 2 + 200,
          });
          expect(mockCore.store.objects.isRemotePendingTruncated).not.toHaveBeenCalled();
          expect(mockCore.store.objects.findRemotePendingById).not.toHaveBeenCalled();
        });
      });

      describe('with an object map that cannot tell whether a stroke is shared only in part', () => {
        beforeEach(() => {
          delete (mockCore.store.objects as any).isRemotePendingTruncated;
          (mockCore.store.objects.findById as jest.Mock).mockReturnValue(undefined);
        });

        it('should return world coords for its last point', () => {
          (mockCore.store.objects.findRemotePendingById as jest.Mock).mockReturnValue(createDrawingPath([30, 40]));

          const result = (component as any).getActiveObjectTip('path-1');

          expect(result).toEqual({
            x: (30 - 5) / 2 + 100,
            y: (40 - 10) / 2 + 200,
          });
        });

        it('should draw the collaborator\'s cursor at the tip of the stroke', () => {
          (mockCore.store.objects.findRemotePendingById as jest.Mock).mockImplementation((id: string) => (id === 'path-1' ? createDrawingPath([30, 40]) : undefined));

          const cursor = renderDrawingCollaborator();

          expect(cursor.transform).toBe(`translate(${(30 - 5) / 2 + 100}px, ${(40 - 10) / 2 + 200}px)`);
          expect(cursor.tracksObject).toBe(true);
        });

        it('should look up only the workspace objects when it has no registry of collaborators\' strokes either', () => {
          delete (mockCore.store.objects as any).findRemotePendingById;

          expect((component as any).getActiveObjectTip('path-1')).toBeNull();

          (mockCore.store.objects.findById as jest.Mock).mockReturnValue(createDrawingPath([30, 40]));
          expect((component as any).getActiveObjectTip('path-1')).toEqual({
            x: (30 - 5) / 2 + 100,
            y: (40 - 10) / 2 + 200,
          });

          const cursor = renderDrawingCollaborator();
          expect(cursor.transform).toBe(`translate(${(30 - 5) / 2 + 100}px, ${(40 - 10) / 2 + 200}px)`);
        });
      });
    });
  });

  describe('selection labels', () => {
    const polygonAt = (x: number, y: number, w: number, h: number) => ({
      rotatedPolygon: {
        topLeft: { x, y },
        topRight: { x: x + w, y },
        bottomRight: { x: x + w, y: y + h },
        bottomLeft: { x, y: y + h },
      },
    });

    const makeGroup = (props: { objectIds: string[]; clientId?: number; userId?: string }) =>
      Object.assign(new MockUpmadeSelectionGroup(), props);

    const setup = (groups: any[], objects: Record<string, any>) => {
      (mockCore.store.objects as any).filter = jest.fn((predicate: (o: any) => boolean) => [...groups, ...Object.values(objects)].filter(predicate));
      (mockCore.store.objects.findById as jest.Mock).mockImplementation((id: string) => objects[id]);
      component.componentDidLoad();
      return (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
    };

    const renderNodes = () => {
      const host = component.render() as any;
      const flat = (host.$children$ ?? []).flat(Infinity).filter(Boolean);
      const byKey = (key: string) => flat.find((candidate: any) => candidate.$key$ === key);
      const hasLabel = (node: any) => (node.$children$ ?? []).some((child: any) => String(child.$attrs$?.class ?? '').includes('cursor-label'));
      return { byKey, hasLabel };
    };

    it('keeps the cursor at the pointer and shows the label above the top-left of the collaborator\'s selection', () => {
      const callback = setup([makeGroup({ objectIds: ['a', 'b'], clientId: 2 })], {
        a: polygonAt(100, 80, 50, 50),
        b: polygonAt(60, 120, 20, 20),
      });
      callback(createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 400, y: 400 } },
      ]));

      expect((component as any).getSelectionAnchor(component.remoteCursors.get(2))).toEqual({ x: 60, y: 80 });

      const { byKey, hasLabel } = renderNodes();
      const cursor = byKey('cursor-2');
      expect(cursor.$attrs$.style.transform).toBe('translate(400px, 400px)');
      expect(hasLabel(cursor)).toBe(false);

      const label = byKey('selection-label-2');
      expect(label.$attrs$.style.transform).toBe('translate(60px, 80px)');
      expect(hasLabel(label)).toBe(true);
    });

    it('moves the label back to the cursor once the selection is gone', () => {
      const groups = [makeGroup({ objectIds: ['a'], clientId: 2 })];
      const callback = setup(groups, { a: polygonAt(100, 80, 50, 50) });
      const states = createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 400, y: 300 } },
      ]);
      callback(states);
      expect(renderNodes().byKey('selection-label-2')).toBeDefined();

      groups.length = 0;
      callback(states);

      const { byKey, hasLabel } = renderNodes();
      expect(byKey('selection-label-2')).toBeUndefined();
      expect(hasLabel(byKey('cursor-2'))).toBe(true);
    });

    it('hides the cursor of a collaborator with a selection once it rests, and shows it when it moves', () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const callback = setup([makeGroup({ objectIds: ['a'], clientId: 2 })], { a: polygonAt(100, 80, 50, 50) });
      const user = { id: 'other', name: 'Other', color: '#00ff00' };
      callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 } }]));
      const staleOf = () => {
        const classes = renderNodes().byKey('cursor-2').$attrs$.class;
        return typeof classes === 'string' ? classes.split(/\s+/).includes('stale') : !!classes.stale;
      };

      expect(staleOf()).toBe(false);

      // Resting: a re-render is scheduled for the moment it turns idle.
      const versionBefore = component.objectVersion;
      jest.advanceTimersByTime(1_600);
      expect(component.objectVersion).toBe(versionBefore + 1);
      expect(staleOf()).toBe(true);
      expect(renderNodes().byKey('selection-label-2')).toBeDefined();

      // Moving again, e.g. to drag the selection.
      callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 420, y: 300 } }]));
      expect(staleOf()).toBe(false);
    });

    it('keeps a resting cursor without a selection visible until it goes stale', () => {
      const callback = setup([], {});
      callback(createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 400, y: 300 } },
      ]));
      const cursor = component.remoteCursors.get(2)!;
      cursor.lastCursorMove = Date.now() - 5_000;

      expect((component as any).isStale(cursor)).toBe(false);
    });

    it("shows a collaborator's status in place of their name, on the cursor and above a selection", () => {
      const groups: any[] = [];
      const callback = setup(groups, { a: polygonAt(100, 80, 50, 50) });
      const user = { id: 'other', name: 'Other', displayName: 'Other', color: '#00ff00' };
      const textOf = (node: any) => {
        const label = (node.$children$ ?? []).find((child: any) => String(child.$attrs$?.class ?? '').includes('cursor-label'));
        const text = (label.$children$ ?? []).find((child: any) => String(child.$attrs$?.class ?? '').includes('cursor-label-text'));
        return text.$children$?.[0]?.$text$;
      };

      callback(new Map([[2, { user, cursor: { x: 400, y: 300 }, status: 'typing…' }]]));
      expect(component.remoteCursors.get(2)!.status).toBe('typing…');
      expect(textOf(renderNodes().byKey('cursor-2'))).toBe('typing…');

      groups.push(makeGroup({ objectIds: ['a'], clientId: 2 }));
      callback(new Map([[2, { user, cursor: { x: 400, y: 300 }, status: 'typing…' }]]));
      expect(textOf(renderNodes().byKey('selection-label-2'))).toBe('typing…');

      callback(new Map([[2, { user, cursor: { x: 400, y: 300 }, status: null }]]));
      expect(textOf(renderNodes().byKey('selection-label-2'))).toBe('Other');
    });

    it("shows no buttons on collaborators' labels by default, and the configured ones with userCursorActions", () => {
      const callback = setup([], {});
      callback(new Map([[2, { user: { id: 'other', color: '#00ff00' }, cursor: { x: 400, y: 300 } }]]));
      const buttonsOf = () => {
        const cursor = renderNodes().byKey('cursor-2');
        const label = (cursor.$children$ ?? []).find((child: any) => String(child.$attrs$?.class ?? '').includes('cursor-label'));
        return (label.$children$ ?? []).filter((child: any) => String(child.$attrs$?.class ?? '') === 'cursor-label-action');
      };
      expect(buttonsOf()).toHaveLength(0);

      const onClick = jest.fn();
      (mockCore as any).engine = { emitCursorLabelAction: jest.fn() };
      component.labelActions = [{ id: 'follow', icon: 'x', label: 'Follow', onClick }];
      const [button] = buttonsOf();
      (button.$attrs$.onClick as (event: unknown) => void)({
        currentTarget: { blur: jest.fn(), getBoundingClientRect: () => ({ x: 2 }) },
        detail: 1,
        stopPropagation: jest.fn(),
      });
      const detail = { actionId: 'follow', cursorKind: 'user', userId: 'other', clientId: 2, anchorRect: { x: 2 } };
      expect(onClick).toHaveBeenCalledWith(detail);
      expect((mockCore as any).engine.emitCursorLabelAction).toHaveBeenCalledWith(detail);
    });

    it('keeps a resting cursor with a status from going stale', () => {
      const callback = setup([], {});
      callback(new Map([[2, { user: { id: 'other', color: '#00ff00' }, cursor: { x: 400, y: 300 }, status: 'typing…' }]]));
      const cursor = component.remoteCursors.get(2)!;
      cursor.lastCursorMove = Date.now() - 60_000;
      expect((component as any).isStale(cursor)).toBe(false);
    });

    it('ignores another tab\'s selection group and matches unstamped groups by user', () => {
      const callback = setup(
        [makeGroup({ objectIds: ['a'], clientId: 9, userId: 'other' }), makeGroup({ objectIds: ['b'], userId: 'third' })],
        { a: polygonAt(10, 10, 5, 5), b: polygonAt(30, 40, 5, 5) },
      );
      callback(createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 400, y: 300 } },
        { clientId: 3, user: { id: 'third', name: 'Third', color: '#0000ff' }, cursor: { x: 500, y: 300 } },
      ]));

      expect((component as any).getSelectionAnchor(component.remoteCursors.get(2))).toBeNull();
      expect((component as any).getSelectionAnchor(component.remoteCursors.get(3))).toEqual({ x: 30, y: 40 });
    });

    describe('while the selected objects move', () => {
      const user = { id: 'other', name: 'Other', color: '#00ff00' };
      const objectsChanged = () => (mockCore.store.objects.onObjectsChange as jest.Mock).mock.calls[0][0]();
      /** Renders, and attaches an element to the label of client 2 like Stencil would. */
      const renderWithLabelElement = () => {
        const label = renderNodes().byKey('selection-label-2');
        const element = { style: { transform: '' } };
        (label.$attrs$.ref as (el: unknown) => void)(element);
        return element;
      };

      it('moves the label with the selection in the write phase, without re-rendering', () => {
        const objects: Record<string, any> = { a: polygonAt(100, 80, 50, 50) };
        const callback = setup([makeGroup({ objectIds: ['a'], clientId: 2 })], objects);
        callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 } }]));
        const element = renderWithLabelElement();
        expect(element.style.transform).toBe('translate(100px, 80px)');

        objects.a = polygonAt(130, 95, 50, 50);
        objectsChanged();
        objectsChanged();
        expect(mockWrites).toHaveLength(1);
        expect(element.style.transform).toBe('translate(100px, 80px)');

        const versionBefore = component.objectVersion;
        flushWrites();
        expect(element.style.transform).toBe('translate(130px, 95px)');
        expect(component.objectVersion).toBe(versionBefore);
      });

      it('writes the label in screen coordinates', () => {
        mockCore = createMockCore({ scale: 2, translateX: 10, translateY: -20 });
        component.core = mockCore;
        const objects: Record<string, any> = { a: polygonAt(100, 80, 50, 50) };
        const callback = setup([makeGroup({ objectIds: ['a'], clientId: 2 })], objects);
        callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 } }]));
        const element = renderWithLabelElement();

        objects.a = polygonAt(110, 90, 50, 50);
        objectsChanged();
        flushWrites();

        const expected = UpmadeViewportOverlayHelper.worldToScreen(mockCore.store.state, 110, 90);
        expect(element.style.transform).toBe(`translate(${expected.x}px, ${expected.y}px)`);
      });

      it('writes the rendered position onto the label, though Stencil would skip a style it rendered before', () => {
        const objects: Record<string, any> = { a: polygonAt(100, 80, 50, 50) };
        const callback = setup([makeGroup({ objectIds: ['a'], clientId: 2 })], objects);
        callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 } }]));
        const element = renderWithLabelElement();

        objects.a = polygonAt(130, 95, 50, 50);
        objectsChanged();
        flushWrites();
        expect(element.style.transform).toBe('translate(130px, 95px)');

        // Moved back to where it was last rendered, then re-rendered (e.g. by a pan) before a write moved it.
        objects.a = polygonAt(100, 80, 50, 50);
        (renderNodes().byKey('selection-label-2').$attrs$.ref as (el: unknown) => void)(element);
        expect(element.style.transform).toBe('translate(100px, 80px)');
      });

      it('re-renders when a selection appears or goes', () => {
        const groups = [makeGroup({ objectIds: ['a'], clientId: 2 })];
        const callback = setup(groups, { a: polygonAt(100, 80, 50, 50) });
        callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 } }]));
        renderWithLabelElement();

        groups.length = 0;
        const versionBefore = component.objectVersion;
        objectsChanged();
        flushWrites();
        expect(component.objectVersion).toBe(versionBefore + 1);
        expect(renderNodes().byKey('selection-label-2')).toBeUndefined();

        groups.push(makeGroup({ objectIds: ['a'], clientId: 2 }));
        objectsChanged();
        flushWrites();
        expect(component.objectVersion).toBe(versionBefore + 2);
        expect(renderNodes().byKey('selection-label-2')).toBeDefined();
      });

      it('re-renders when the label has no element yet', () => {
        const objects: Record<string, any> = { a: polygonAt(100, 80, 50, 50) };
        const callback = setup([makeGroup({ objectIds: ['a'], clientId: 2 })], objects);
        callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 } }]));
        renderNodes();

        objects.a = polygonAt(130, 95, 50, 50);
        const versionBefore = component.objectVersion;
        objectsChanged();
        flushWrites();
        expect(component.objectVersion).toBe(versionBefore + 1);
      });

      it('forgets a removed label element', () => {
        const objects: Record<string, any> = { a: polygonAt(100, 80, 50, 50) };
        const callback = setup([makeGroup({ objectIds: ['a'], clientId: 2 })], objects);
        callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 } }]));
        const element = renderWithLabelElement();
        (renderNodes().byKey('selection-label-2').$attrs$.ref as (el: unknown) => void)(null);

        objects.a = polygonAt(130, 95, 50, 50);
        const versionBefore = component.objectVersion;
        objectsChanged();
        flushWrites();
        expect(element.style.transform).toBe('translate(100px, 80px)');
        expect(component.objectVersion).toBe(versionBefore + 1);
      });

      it('re-renders while a collaborator draws, so their cursor follows the drawing tip', () => {
        const callback = setup([], {});
        callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 }, activeObjectId: 'path' }]));
        renderNodes();

        const versionBefore = component.objectVersion;
        objectsChanged();
        flushWrites();
        expect(component.objectVersion).toBe(versionBefore + 1);
      });

      it('skips changes without collaborators, and a queued write after disconnecting', () => {
        const callback = setup([makeGroup({ objectIds: ['a'], clientId: 2 })], { a: polygonAt(100, 80, 50, 50) });
        objectsChanged();
        expect(mockWrites).toHaveLength(0);

        callback(createAwarenessStates([{ clientId: 2, user, cursor: { x: 400, y: 300 } }]));
        objectsChanged();
        expect(mockWrites).toHaveLength(1);
        component.disconnectedCallback();
        const versionBefore = component.objectVersion;
        flushWrites();
        expect(component.objectVersion).toBe(versionBefore);
      });
    });

    it("lifts the label above the titlebar of a selected object at the selection's top, like an agent's labels", () => {
      mockCore = createMockCore({ scale: 2 });
      component.core = mockCore;
      const withBox = (polygon: ReturnType<typeof polygonAt>, x: number, y: number) => ({ ...polygon, rotatedBoundingBox: { x, y } });
      const titled = withBox(polygonAt(100, 80, 50, 50), 100, 80);
      const lower = withBox(polygonAt(60, 120, 20, 20), 60, 120);
      (mockCore as any).objectTitlebarManager = {
        isEnabled: true,
        getTitlebarLift: jest.fn((object: unknown) => (object === titled ? 32 : 0)),
      };
      const callback = setup([makeGroup({ objectIds: ['a', 'b'], clientId: 2 })], { a: titled, b: lower });
      callback(createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: { x: 400, y: 300 } },
      ]));

      // 32px of titlebar at scale 2 lifts the label 16 world units.
      expect((component as any).getSelectionAnchor(component.remoteCursors.get(2))).toEqual({ x: 60, y: 64 });

      // A titlebar on an object below the selection's top does not lift it.
      (mockCore as any).objectTitlebarManager.getTitlebarLift.mockImplementation((object: unknown) => (object === lower ? 32 : 0));
      expect((component as any).getSelectionAnchor(component.remoteCursors.get(2))).toEqual({ x: 60, y: 80 });
    });

    it('keeps the label above the selection when the pointer leaves the canvas', () => {
      const callback = setup([makeGroup({ objectIds: ['a'], clientId: 2 })], { a: polygonAt(20, 30, 10, 10) });
      callback(createAwarenessStates([
        { clientId: 2, user: { id: 'other', name: 'Other', color: '#00ff00' }, cursor: null },
      ]));

      const { byKey } = renderNodes();
      expect(byKey('cursor-2')).toBeUndefined();
      expect(byKey('selection-label-2').$attrs$.style.transform).toBe('translate(20px, 30px)');
    });
  });

  describe('cursor label', () => {
    interface VNode {
      $tag$?: unknown;
      $attrs$?: Record<string, any> | null;
      $children$?: VNode[] | null;
      $text$?: string;
    }
    const byClass = (node: VNode | null | undefined, className: string, out: VNode[] = []): VNode[] => {
      if (!node) return out;
      if (typeof node.$attrs$?.class === 'string' && node.$attrs$.class.split(' ').includes(className)) out.push(node);
      (node.$children$ ?? []).forEach(child => byClass(child, className, out));
      return out;
    };
    const renderUser = (user: Record<string, unknown>, cursor = { x: 200, y: 200 }) => {
      component.componentDidLoad();
      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
      callback(new Map([[2, { user: { id: 'other', color: '#00ff00', ...user }, cursor }]]));
      return component.render() as unknown as VNode;
    };

    it("shows a circle in the user's color before the name by default", () => {
      const root = renderUser({ displayName: 'Ada' });
      const [label] = byClass(root, 'cursor-label');
      const [icon] = byClass(root, 'cursor-label-icon');

      expect(label.$attrs$!.class).toContain('has-dot');
      expect(label.$attrs$!.class).not.toContain('has-icon');
      expect(icon.$tag$).toBe('span');
      expect(icon.$attrs$!.class).toContain('cursor-label-dot');
      expect(icon.$attrs$!.style).toEqual({ backgroundColor: '#00ff00' });
      expect(byClass(root, 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 'Ada' });
    });

    it("draws the user's cursor icon as an image before the name", () => {
      const root = renderUser({ displayName: 'Ada', cursorIcon: '<svg viewBox="0 0 1 1"/>' });
      const [icon] = byClass(root, 'cursor-label-icon');

      expect(icon.$tag$).toBe('img');
      expect(decodeURIComponent(icon.$attrs$!.src)).toBe('data:image/svg+xml;charset=utf-8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>');
    });

    it('shows the circle instead of an icon a collaborator sends that cannot be drawn safely', () => {
      const root = renderUser({ displayName: 'Ada', cursorIcon: '<img src=x onerror="alert(1)">' });
      const icons = byClass(root, 'cursor-label-icon');
      expect(icons).toHaveLength(1);
      expect(icons[0].$tag$).toBe('span');
      expect(icons[0].$attrs$!.class).toContain('cursor-label-dot');
    });

    it('shows the icon on the edge indicator of an off-screen user', () => {
      const root = renderUser({ displayName: 'Ada Lovelace', cursorIcon: '/icons/ada.svg' }, { x: 5000, y: 200 });
      const [label] = byClass(root, 'edge-label');

      expect(byClass(label, 'cursor-label-icon')[0].$attrs$!.src).toBe('/icons/ada.svg');
      expect(byClass(label, 'cursor-label-text')[0].$children$?.[0]).toMatchObject({ $text$: 'AL' });
    });
  });

  describe("carets of collaborators editing a text", () => {
    const user = { id: 'other', displayName: 'Ada', color: '#00ff00' };
    let caretPoints: Map<string, { x: number; y: number }>;
    let setPeerCarets: jest.Mock;
    let frames: Array<() => void>;
    let originalRaf: typeof requestAnimationFrame;
    let originalCancel: typeof cancelAnimationFrame;

    const runFrame = () => frames.splice(0).forEach(frame => frame());
    const classesOf = (node: any): string[] => {
      const classes = node.$attrs$.class;
      return typeof classes === 'string' ? classes.split(/\s+/) : Object.keys(classes).filter(name => classes[name]);
    };
    const renderNodes = () => {
      const host = component.render() as any;
      const flat = (host.$children$ ?? []).flat(Infinity).filter(Boolean);
      const byKey = (key: string) => flat.find((candidate: any) => candidate.$key$ === key);
      const hasLabel = (node: any) => (node.$children$ ?? []).some((child: any) => String(child.$attrs$?.class ?? '').includes('cursor-label'));
      return { byKey, hasLabel };
    };
    /** Renders, and attaches an element to the label of client 2 like Stencil would. */
    const renderWithLabelElement = (key = 'caret-label-2') => {
      const label = renderNodes().byKey(key);
      const element = { style: { transform: '' } };
      (label.$attrs$.ref as (el: unknown) => void)(element);
      return element;
    };
    const setup = (groups: any[] = [], objects: Record<string, any> = {}) => {
      (mockCore.store.objects as any).filter = jest.fn((predicate: (o: any) => boolean) => [...groups, ...Object.values(objects)].filter(predicate));
      (mockCore.store.objects.findById as jest.Mock).mockImplementation((id: string) => objects[id]);
      component.componentDidLoad();
      const callback = (mockCore.store.objects.onAwarenessChange as jest.Mock).mock.calls[0][0];
      return (state: Record<string, unknown>) => callback(new Map([[2, { user, cursor: { x: 400, y: 300 }, ...state }]]));
    };

    beforeEach(() => {
      caretPoints = new Map();
      setPeerCarets = jest.fn();
      (mockCore as any).textCaretManager = { setPeerCarets, getPeerCaretPoint: (key: string) => caretPoints.get(key) ?? null };
      frames = [];
      originalRaf = globalThis.requestAnimationFrame;
      originalCancel = globalThis.cancelAnimationFrame;
      globalThis.requestAnimationFrame = ((frame: () => void) => frames.push(frame)) as unknown as typeof requestAnimationFrame;
      globalThis.cancelAnimationFrame = ((id: number) => frames.splice(id - 1, 1)) as unknown as typeof cancelAnimationFrame;
      mockWrites.length = 0;
    });

    afterEach(() => {
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCancel;
    });

    it("gives the engine each collaborator's caret, in their colour, at a whole position", () => {
      const send = setup();
      send({ textCaret: { objectId: 't1', head: 4.7 } });

      expect(component.remoteCursors.get(2)!.textCaret).toEqual({ objectId: 't1', head: 4 });
      expect(setPeerCarets).toHaveBeenLastCalledWith([{ key: 'u:2', objectId: 't1', head: 4, color: '#00ff00' }]);

      send({ textCaret: null });
      expect(setPeerCarets).toHaveBeenLastCalledWith([]);
    });

    it.each([
      ['an object ID that is not a string', { objectId: 5, head: 1 }],
      ['an empty object ID', { objectId: '', head: 1 }],
      ['an overlong object ID', { objectId: 'x'.repeat(101), head: 1 }],
      ['a negative position', { objectId: 't1', head: -1 }],
      ['a position that is not finite', { objectId: 't1', head: Infinity }],
      ['a position that is not a number', { objectId: 't1', head: '3' }],
      ['a caret that is not an object', 't1'],
    ])('ignores a caret with %s', (_case, textCaret) => {
      setup()({ textCaret });

      expect(component.remoteCursors.get(2)!.textCaret).toBeNull();
      expect(setPeerCarets).toHaveBeenLastCalledWith([]);
    });

    it('shows the label at the top-right of the caret once drawn, in place of the arrow\'s and the selection\'s, and hides the arrow', () => {
      const group = Object.assign(new MockUpmadeSelectionGroup(), { objectIds: ['t1'], clientId: 2 });
      const send = setup([group], {
        t1: { rotatedPolygon: { topLeft: { x: 100, y: 80 }, topRight: { x: 150, y: 80 }, bottomRight: { x: 150, y: 100 }, bottomLeft: { x: 100, y: 100 } } },
      });
      send({ textCaret: { objectId: 't1', head: 3 } });
      // Not drawn yet: the label stays above the selection.
      expect(renderNodes().byKey('selection-label-2')).toBeDefined();

      caretPoints.set('u:2', { x: 130, y: 82 });
      const { byKey, hasLabel } = renderNodes();
      const label = byKey('caret-label-2');
      expect(classesOf(label)).toEqual(['awareness-caret-label']);
      expect(label.$attrs$.style.transform).toBe('translate(130px, 82px)');
      expect(hasLabel(label)).toBe(true);
      expect(byKey('selection-label-2')).toBeUndefined();
      const cursor = byKey('cursor-2');
      expect(hasLabel(cursor)).toBe(false);
      expect(classesOf(cursor)).toEqual(expect.arrayContaining(['is-at-caret', 'stale']));
      expect(classesOf(cursor)).not.toContain('is-selecting');
    });

    it('keeps the label at the arrow while the caret is off screen, and shows it even without a pointer', () => {
      const send = setup();
      send({ textCaret: { objectId: 't1', head: 3 } });
      caretPoints.set('u:2', { x: 5000, y: 82 });
      expect(renderNodes().byKey('caret-label-2')).toBeUndefined();
      expect(renderNodes().hasLabel(renderNodes().byKey('cursor-2'))).toBe(true);

      caretPoints.set('u:2', { x: 130, y: 82 });
      send({ textCaret: { objectId: 't1', head: 3 }, cursor: null });
      const { byKey } = renderNodes();
      expect(byKey('caret-label-2')).toBeDefined();
      expect(byKey('cursor-2')).toBeUndefined();
    });

    it('shows the arrow while they move the pointer after the caret moved, until it rests or they type again', () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      caretPoints.set('u:2', { x: 130, y: 82 });
      const send = setup();
      const isHidden = () => classesOf(renderNodes().byKey('cursor-2')).includes('stale');
      send({ textCaret: { objectId: 't1', head: 3 } });
      expect(isHidden()).toBe(true);

      jest.advanceTimersByTime(100);
      send({ textCaret: { objectId: 't1', head: 3 }, cursor: { x: 420, y: 300 } });
      expect(isHidden()).toBe(false);

      const versionBefore = component.objectVersion;
      jest.advanceTimersByTime(1_501);
      expect(component.objectVersion).toBe(versionBefore + 1);
      expect(isHidden()).toBe(true);

      send({ textCaret: { objectId: 't1', head: 3 }, cursor: { x: 440, y: 300 } });
      expect(isHidden()).toBe(false);
      jest.advanceTimersByTime(100);
      send({ textCaret: { objectId: 't1', head: 4 }, cursor: { x: 440, y: 300 } });
      expect(isHidden()).toBe(true);
    });

    it('hides the edge indicator of an off-screen pointer while the label is at the caret', () => {
      caretPoints.set('u:2', { x: 130, y: 82 });
      setup()({ textCaret: { objectId: 't1', head: 3 }, cursor: { x: 5000, y: 300 } });

      expect(classesOf(renderNodes().byKey('edge-2'))).toContain('stale');
    });

    it('moves the label with the caret every frame in the write phase, without re-rendering', () => {
      caretPoints.set('u:2', { x: 130, y: 82 });
      setup()({ textCaret: { objectId: 't1', head: 3 } });
      const element = renderWithLabelElement();
      expect(element.style.transform).toBe('translate(130px, 82px)');
      expect(frames).toHaveLength(1);

      caretPoints.set('u:2', { x: 138, y: 82 });
      runFrame();
      expect(frames).toHaveLength(1);
      expect(mockWrites).toHaveLength(1);
      const versionBefore = component.objectVersion;
      flushWrites();
      expect(element.style.transform).toBe('translate(138px, 82px)');

      // Panned and zoomed: the label stays on the caret.
      Object.assign(mockCore.store.state, { scale: 2, translateX: 10, translateY: -20 });
      runFrame();
      flushWrites();
      const expected = UpmadeViewportOverlayHelper.worldToScreen(mockCore.store.state, 138, 82);
      expect(element.style.transform).toBe(`translate(${expected.x}px, ${expected.y}px)`);
      expect(component.objectVersion).toBe(versionBefore);
    });

    it('re-renders when the label moves between the caret and the arrow', () => {
      caretPoints.set('u:2', { x: 130, y: 82 });
      setup()({ textCaret: { objectId: 't1', head: 3 } });
      renderWithLabelElement();

      caretPoints.delete('u:2');
      const versionBefore = component.objectVersion;
      runFrame();
      flushWrites();
      expect(component.objectVersion).toBe(versionBefore + 1);
      expect(renderNodes().byKey('caret-label-2')).toBeUndefined();
    });

    it('follows carets only while a collaborator edits a text, and drops them from the engine on disconnect', () => {
      caretPoints.set('u:2', { x: 130, y: 82 });
      const send = setup();
      send({ textCaret: { objectId: 't1', head: 3 } });
      expect(frames).toHaveLength(1);

      send({ textCaret: null });
      expect(frames).toHaveLength(0);

      send({ textCaret: { objectId: 't1', head: 3 } });
      runFrame();
      component.disconnectedCallback();
      expect(frames).toHaveLength(0);
      expect(setPeerCarets).toHaveBeenLastCalledWith([]);
      const versionBefore = component.objectVersion;
      flushWrites();
      expect(component.objectVersion).toBe(versionBefore);
    });
  });
});
