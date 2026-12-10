import * as Y from 'yjs';
import { UpmadeObjectMap } from './object-map.structure';
import { UpmadePath } from '../objects/path.class';
import type { UpmadeCore } from '../core/core.class';

// Real Yjs on purpose: these tests pin that objects inserted as pending stay out of the document and the undo history
// until they are committed.

/** Minimal persistable object; the reviver turns serialized data back into one. */
class FakeObject {
  id: string;
  x = 0;
  constructor(id: string, x = 0) {
    this.id = id;
    this.x = x;
  }
  get rotatedBoundingBox() {
    return { x: this.x, y: 0, z: 1, width: 10, height: 10 };
  }
  serialize() {
    return { __class__: 'FakeObject', id: this.id, x: this.x };
  }
}

jest.mock('../core/reviver.class', () => ({
  UpmadeReviver: jest.fn().mockImplementation(() => ({
    revive: (data: { id: string; x: number }) => new FakeObject(data.id, data.x),
  })),
}));
jest.mock('../objects/selection-box.class');
jest.mock('../objects/selection-group.class');
jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));
jest.mock('../../helpers/migration.helper', () => ({ runMigrations: jest.fn() }));

const createCore = () => ({
  rerender: jest.fn(),
  editorId: undefined,
  user: undefined,
  anchorManager: { rebuildIndex: jest.fn() },
  engine: {
    emitObjectsChange: jest.fn(),
    emitObjectsAdded: jest.fn(),
    emitObjectsRemoved: jest.fn(),
    emitObjectsUpdated: jest.fn(),
  },
  store: {
    state: { debugInfo: {}, isDragging: false, isResizing: false, isRotating: false },
    invalidateSelectionCache: jest.fn(),
  },
});

const ydocOf = (map: UpmadeObjectMap<any>): Y.Doc => (map as any)._ydoc;

/** Draws the way the brush does: insert as pending, mark it active, then grow it locally. */
const startPending = (map: UpmadeObjectMap<any>, id: string, moves: number) => {
  map.insert(new FakeObject(id, 0) as any, { pending: true });
  map.setActiveDrawingObject(id);
  for (let i = 1; i <= moves; i++) {
    map.update(new FakeObject(id, i) as any);
  }
};

describe('UpmadeObjectMap pending objects (real Yjs)', () => {
  let map: UpmadeObjectMap<any>;
  let core: ReturnType<typeof createCore>;
  let yObjects: Y.Map<any>;
  /** Origins of the document updates since the earlier action. */
  let writes: unknown[];
  let undoLengthBefore: number;

  beforeEach(async () => {
    core = createCore();
    map = new UpmadeObjectMap<any>();
    await map.initialize(core as unknown as UpmadeCore, 'ws', { providers: [] });
    // An earlier, finished action the user can undo.
    map.insert(new FakeObject('earlier', 0) as any);
    map.stopUndoCapturing();
    yObjects = ydocOf(map).getMap('objects');
    writes = [];
    ydocOf(map).on('update', (_update: Uint8Array, origin: unknown) => writes.push(origin));
    undoLengthBefore = map.undoManager!.undoStack.length;
    core.rerender.mockClear();
  });

  afterEach(() => {
    map.destroy();
  });

  describe('insert', () => {
    it('keeps the object out of the document', () => {
      expect(map.insert(new FakeObject('stroke', 0) as any, { pending: true })).toBe(true);

      expect(yObjects.has('stroke')).toBe(false);
      expect(writes).toEqual([]);
    });

    it('marks the object as pending', () => {
      map.insert(new FakeObject('stroke', 0) as any, { pending: true });

      expect(map.isPending('stroke')).toBe(true);
      expect(map.isPending('earlier')).toBe(false);
    });

    it('adds the object to the local map', () => {
      const object = new FakeObject('stroke', 0);
      map.insert(object as any, { pending: true });

      expect(map.findById('stroke')).toBe(object);
      expect(map.allObjects().map(o => o.id)).toEqual(['earlier', 'stroke']);
      expect(map.totalCount).toBe(2);
      expect(map.some(o => o.id === 'stroke')).toBe(true);
    });

    it('records no undo step', () => {
      map.insert(new FakeObject('stroke', 0) as any, { pending: true });

      expect(map.undoManager!.undoStack.length).toBe(undoLengthBefore);
    });

    it('rerenders, as no document observer does', () => {
      map.insert(new FakeObject('stroke', 0) as any, { pending: true });

      expect(core.rerender).toHaveBeenCalled();
    });

    it('rejects an object without an id', () => {
      expect(map.insert(new FakeObject('', 0) as any, { pending: true })).toBe(false);

      expect(map.isPending('')).toBe(false);
      expect(map.totalCount).toBe(1);
    });
  });

  describe('update', () => {
    it('keeps the object out of the document', () => {
      startPending(map, 'stroke', 3);

      expect(yObjects.has('stroke')).toBe(false);
      expect(writes).toEqual([]);
      expect(map.undoManager!.undoStack.length).toBe(undoLengthBefore);
    });

    it('changes the object locally', () => {
      startPending(map, 'stroke', 3);

      expect(map.findById('stroke').x).toBe(3);
      expect(map.isPending('stroke')).toBe(true);
    });

    it('moves the object in the spatial index', () => {
      startPending(map, 'stroke', 0);

      map.update(new FakeObject('stroke', 500) as any);

      expect(map.query({ x: 495, y: 0, z: 1, width: 20, height: 10 }).map(o => o.id)).toEqual(['stroke']);
      expect(map.query({ x: 100, y: 0, z: 1, width: 20, height: 10 })).toEqual([]);
    });

    it('keeps one entry per object while it moves among many others', () => {
      map.transaction(() => {
        for (let i = 0; i < 200; i++) {
          map.insert(new FakeObject(`o${i}`, i * 37 - 3000) as any);
        }
      });
      startPending(map, 'stroke', 0);

      for (const x of [-5000, 4000, 12, -250, 9000]) {
        map.update(new FakeObject('stroke', x) as any);
      }

      expect(map.totalCount).toBe(202);
      expect(map.allObjects().filter(o => o.id === 'stroke')).toHaveLength(1);
      expect(map.query({ x: 8995, y: 0, z: 1, width: 20, height: 10 }).map(o => o.id)).toEqual(['stroke']);
      expect(map.query({ x: -5005, y: 0, z: 1, width: 20, height: 10 })).toEqual([]);
      expect(map.findById('stroke').x).toBe(9000);
      expect(yObjects.has('stroke')).toBe(false);
    });

    it('rerenders, as no document observer does', () => {
      startPending(map, 'stroke', 0);
      core.rerender.mockClear();

      map.update(new FakeObject('stroke', 1) as any);

      expect(core.rerender).toHaveBeenCalled();
    });

    it('writes nothing for a temporary update', () => {
      startPending(map, 'stroke', 0);

      map.update(new FakeObject('stroke', 1) as any, { temporary: true });

      expect(writes).toEqual([]);
      expect((map as any)._temporaryItemsCount).toBe(0);
      expect(map.findById('stroke').x).toBe(1);
    });

    it('writes nothing inside a transaction', () => {
      startPending(map, 'stroke', 0);

      map.transaction(() => {
        map.update(new FakeObject('stroke', 1) as any);
        map.update(new FakeObject('stroke', 2) as any);
      });

      expect(yObjects.has('stroke')).toBe(false);
      expect(writes).toEqual([]);
      expect(map.findById('stroke').x).toBe(2);
    });

    it('writes only the committed object when both change in one transaction', () => {
      startPending(map, 'stroke', 0);

      map.transaction(() => {
        map.update(new FakeObject('stroke', 1) as any);
        map.update(new FakeObject('earlier', 7) as any);
      });

      expect(writes).toHaveLength(1);
      expect(yObjects.get('earlier').x).toBe(7);
      expect(yObjects.has('stroke')).toBe(false);
    });

    it('does not notify the local objects change subscribers', () => {
      const callback = jest.fn();
      map.onLocalObjectsChange(callback);

      startPending(map, 'stroke', 2);

      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe('commit', () => {
    it('writes the latest state to the document once', () => {
      startPending(map, 'stroke', 3);

      expect(map.commit('stroke')).toBe(true);

      expect(yObjects.get('stroke')).toEqual({ __class__: 'FakeObject', id: 'stroke', x: 3 });
      expect(writes).toEqual(['local']);
      expect(map.isPending('stroke')).toBe(false);
    });

    it('records one undo step', () => {
      startPending(map, 'stroke', 3);

      map.commit('stroke');

      expect(map.undoManager!.undoStack.length).toBe(undoLengthBefore + 1);
    });

    it('starts a new undo step, so undo removes only the object', () => {
      startPending(map, 'stroke', 3);
      map.commit('stroke');
      map.stopUndoCapturing();

      map.undo();

      expect(map.findById('stroke')).toBeUndefined();
      expect(yObjects.has('stroke')).toBe(false);
      expect(map.findById('earlier')).toBeDefined();
    });

    it('lets redo restore the committed state', () => {
      startPending(map, 'stroke', 3);
      map.commit('stroke');
      map.stopUndoCapturing();

      map.undo();
      map.redo();

      expect(map.findById('stroke').x).toBe(3);
      expect(yObjects.get('stroke').x).toBe(3);
      expect(map.isPending('stroke')).toBe(false);
    });

    it('returns false the second time and writes nothing more', () => {
      startPending(map, 'stroke', 1);
      map.commit('stroke');

      expect(map.commit('stroke')).toBe(false);

      expect(writes).toHaveLength(1);
      expect(map.undoManager!.undoStack.length).toBe(undoLengthBefore + 1);
    });

    it('returns false for an object that is not pending', () => {
      expect(map.commit('earlier')).toBe(false);
      expect(map.commit('missing')).toBe(false);

      expect(writes).toEqual([]);
    });

    it('lets later updates write to the document like any other object', () => {
      startPending(map, 'stroke', 1);
      map.commit('stroke');

      map.update(new FakeObject('stroke', 9) as any);

      expect(yObjects.get('stroke').x).toBe(9);
      expect(writes).toHaveLength(2);
    });

    it('notifies the local objects change subscribers once', () => {
      const callback = jest.fn();
      map.onLocalObjectsChange(callback);
      startPending(map, 'stroke', 2);

      map.commit('stroke');

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(new Set(['stroke']));
    });

    it('keeps an undo done while drawing from touching the pending object', () => {
      startPending(map, 'stroke', 2);

      map.undo();

      expect(map.findById('earlier')).toBeUndefined();
      expect(map.findById('stroke').x).toBe(2);
      expect(map.isPending('stroke')).toBe(true);

      map.commit('stroke');

      expect(yObjects.get('stroke').x).toBe(2);
    });
  });

  describe('discard', () => {
    it('removes the object without writing to the document', () => {
      startPending(map, 'stroke', 3);

      map.discard('stroke');

      expect(map.findById('stroke')).toBeUndefined();
      expect(map.isPending('stroke')).toBe(false);
      expect(writes).toEqual([]);
      expect(map.undoManager!.undoStack.length).toBe(undoLengthBefore);
    });

    it('clears the active drawing object', () => {
      startPending(map, 'stroke', 1);

      map.discard('stroke');

      expect(map.localActiveDrawingObjectId).toBeNull();
    });

    it('lets the next undo revert the previous action', () => {
      startPending(map, 'stroke', 2);

      map.discard('stroke');
      map.undo();

      expect(map.findById('earlier')).toBeUndefined();
      expect(map.findById('stroke')).toBeUndefined();
    });

    it('leaves nothing to commit', () => {
      startPending(map, 'stroke', 1);
      map.discard('stroke');

      expect(map.commit('stroke')).toBe(false);
      expect(yObjects.has('stroke')).toBe(false);
    });
  });

  describe('remove', () => {
    it('removes the object without a delete in the document', () => {
      startPending(map, 'stroke', 3);

      map.remove(o => o.id === 'stroke');

      expect(map.findById('stroke')).toBeUndefined();
      expect(map.isPending('stroke')).toBe(false);
      expect(writes).toEqual([]);
      expect(map.undoManager!.undoStack.length).toBe(undoLengthBefore);
    });

    it('deletes only the committed objects it matches from the document', () => {
      startPending(map, 'stroke', 1);

      map.remove(() => true);

      expect(writes).toHaveLength(1);
      expect(yObjects.size).toBe(0);
      expect(map.totalCount).toBe(0);
      expect(map.isPending('stroke')).toBe(false);
    });

    it('leaves nothing to commit', () => {
      startPending(map, 'stroke', 1);
      map.remove(o => o.id === 'stroke');

      expect(map.commit('stroke')).toBe(false);
    });
  });

  describe('loadFromYjs', () => {
    it('keeps pending objects in their latest state', () => {
      startPending(map, 'stroke', 4);

      map.loadFromYjs();

      expect(map.findById('stroke').x).toBe(4);
      expect(map.isPending('stroke')).toBe(true);
      expect(map.findById('earlier')).toBeDefined();
      expect(yObjects.has('stroke')).toBe(false);
    });

    it('keeps pending objects next to objects that arrived meanwhile', () => {
      startPending(map, 'stroke', 1);
      const remote = new Y.Doc();
      remote.getMap('objects').set('remote', { __class__: 'FakeObject', id: 'remote', x: 40 });
      Y.applyUpdate(ydocOf(map), Y.encodeStateAsUpdate(remote), 'remote');

      map.loadFromYjs();

      expect(map.allObjects().map(o => o.id).sort()).toEqual(['earlier', 'remote', 'stroke']);
      expect(map.isPending('stroke')).toBe(true);
      expect(map.isPending('remote')).toBe(false);
    });

    it('can still commit a kept object', () => {
      startPending(map, 'stroke', 2);
      map.loadFromYjs();

      expect(map.commit('stroke')).toBe(true);

      expect(yObjects.get('stroke').x).toBe(2);
    });

    it('keeps them spatially indexed', () => {
      startPending(map, 'stroke', 0);
      map.update(new FakeObject('stroke', 800) as any);

      map.loadFromYjs();

      expect(map.query({ x: 795, y: 0, z: 1, width: 20, height: 10 }).map(o => o.id)).toEqual(['stroke']);
    });
  });

  describe('reset', () => {
    it('drops pending objects', () => {
      startPending(map, 'stroke', 2);

      map.reset();

      expect(map.findById('stroke')).toBeUndefined();
      expect(map.isPending('stroke')).toBe(false);
      expect(map.commit('stroke')).toBe(false);
      expect(yObjects.has('stroke')).toBe(false);
    });
  });

  describe('destroy', () => {
    it('commits pending objects in their latest state', () => {
      const peer = new Y.Doc();
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(ydocOf(map)));
      ydocOf(map).on('update', (update: Uint8Array) => Y.applyUpdate(peer, update));
      startPending(map, 'stroke', 5);
      startPending(map, 'second', 2);

      map.destroy();

      const objects = peer.getMap<any>('objects');
      expect(objects.get('stroke')).toEqual({ __class__: 'FakeObject', id: 'stroke', x: 5 });
      expect(objects.get('second')).toEqual({ __class__: 'FakeObject', id: 'second', x: 2 });
      expect(objects.get('earlier')).toBeDefined();
    });

    it('runs the before-destroy callbacks first, so a tool can finish its stroke before the rest is committed', () => {
      startPending(map, 'stroke', 1);
      let committedBefore: boolean | undefined;
      map.onBeforeDestroy(() => {
        committedBefore = yObjects.has('stroke');
        // What the brush does when the editor is torn down mid-stroke: its last state, then commit.
        map.update(new FakeObject('stroke', 9) as any);
        map.commit('stroke');
      });

      map.destroy();

      expect(committedBefore).toBe(false);
      expect(yObjects.get('stroke')).toEqual({ __class__: 'FakeObject', id: 'stroke', x: 9 });
    });

    it('commits what the before-destroy callbacks leave pending', () => {
      startPending(map, 'stroke', 1);
      map.onBeforeDestroy(() => undefined);

      map.destroy();

      expect(yObjects.get('stroke')).toEqual({ __class__: 'FakeObject', id: 'stroke', x: 1 });
    });

    it('writes nothing for objects that were discarded', () => {
      startPending(map, 'stroke', 1);
      map.discard('stroke');

      map.destroy();

      expect(writes).toEqual([]);
    });
  });

  describe('without awareness', () => {
    /** Same-realm deep clone: Yjs rejects objects from Jest's structuredClone realm. */
    const sameRealmClone = (value: any): any => {
      if (Array.isArray(value)) return value.map(sameRealmClone);
      if (value && typeof value === 'object') {
        const result: Record<string, unknown> = {};
        for (const key of Object.keys(value)) {
          if (value[key] !== undefined) result[key] = sameRealmClone(value[key]);
        }
        return result;
      }
      return value;
    };

    let originalStructuredClone: typeof structuredClone;
    beforeAll(() => {
      originalStructuredClone = globalThis.structuredClone;
      (globalThis as any).structuredClone = sameRealmClone;
    });
    afterAll(() => {
      (globalThis as any).structuredClone = originalStructuredClone;
    });

    it('draws, commits and discards paths without sharing them', () => {
      jest.useFakeTimers();
      try {
        expect(map.hasAwareness).toBe(false);
        const path = new UpmadePath({ points: [[0, 0]], fill: { light: '#000', dark: '#fff' }, strokeWidth: 4 });
        path.id = 'path';

        expect(() => {
          map.insert(path, { pending: true });
          for (let i = 1; i <= 5; i++) {
            const current = map.findById('path') as UpmadePath;
            const next = new UpmadePath({ points: [...current.points, [i * 10, i * 5]], fill: path.fill, strokeWidth: 4 });
            next.id = 'path';
            map.update(next);
            map.updateCursorPosition(i * 10, i * 5);
          }
          map.clearCursorPosition();
          map.commit('path');

          const discarded = new UpmadePath({ points: [[0, 0]] });
          discarded.id = 'discarded';
          map.insert(discarded, { pending: true });
          map.update(discarded);
          map.discard('discarded');

          const removed = new UpmadePath({ points: [[0, 0]] });
          removed.id = 'removed';
          map.insert(removed, { pending: true });
          map.remove(o => o.id === 'removed');
        }).not.toThrow();

        expect(yObjects.get('path').points).toHaveLength(6);
        expect(yObjects.has('discarded')).toBe(false);
        expect(yObjects.has('removed')).toBe(false);
        expect(map.remotePendingObjects).toEqual([]);
        expect(map.isRemotePending('path')).toBe(false);
        expect(map.findRemotePendingById('path')).toBeUndefined();
        expect(jest.getTimerCount()).toBe(0);
      } finally {
        jest.useRealTimers();
      }
    });

    it('commits a pending path on destroy', () => {
      const peer = new Y.Doc();
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(ydocOf(map)));
      ydocOf(map).on('update', (update: Uint8Array) => Y.applyUpdate(peer, update));
      const path = new UpmadePath({ points: [[0, 0], [5, 5]] });
      path.id = 'path';
      map.insert(path, { pending: true });

      expect(() => map.destroy()).not.toThrow();

      expect(peer.getMap<any>('objects').get('path').points).toEqual([
        [0, 0],
        [5, 5],
      ]);
    });
  });
});
