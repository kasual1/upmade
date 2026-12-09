import * as Y from 'yjs';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import { UpmadeObjectMap } from './object-map.structure';
import { UpmadeStore } from '../core/store.class';
import { UpmadePath } from '../objects/path.class';
import { UpmadeZOrderHelper } from '../../helpers/z-order.helper';
import { UPMADE_LIVE_STROKE_FIELD, UpmadeLiveStroke, UpmadeLiveStrokeHelper } from '../../helpers/live-stroke.helper';
import type { UpmadeCore } from '../core/core.class';
import type { UpmadeEngineState } from '../../interfaces/engine-state.interface';
import type { IUpmadeUser } from '../../interfaces/user.interface';
import type { ISyncProvider, ProviderFactory } from '../../interfaces/sync-provider.interface';
import type { UpmadeAwarenessAgent } from '../../interfaces/agent.interface';

// Real Yjs, real awareness and the real reviver on purpose: these tests pin what collaborators see of a stroke
// while it is drawn, which only travels through awareness, and how it hands over to the finished stroke in Yjs.

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));
jest.mock('../../helpers/migration.helper', () => ({ runMigrations: jest.fn() }));

/** Same-realm deep clone: Yjs rejects objects from Jest's structuredClone realm, which `serialize()` uses. */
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

const createCore = (userId: string) => {
  const store = new UpmadeStore({
    scale: 1,
    translateX: 0,
    translateY: 0,
    viewportWidth: 1000,
    viewportHeight: 800,
    isEnabled: true,
    isReady: true,
    activeWorkspace: { id: 'ws' },
    pointers: new Map(),
    objects: null,
    contextMenuItems: [],
    workspaces: [],
    debugInfo: {},
    cursor: { icon: '' },
  } as unknown as UpmadeEngineState);
  return {
    rerender: jest.fn(),
    editorId: undefined,
    user: { id: userId },
    anchorManager: { rebuildIndex: jest.fn() },
    engine: {
      emitObjectsChange: jest.fn(),
      emitObjectsAdded: jest.fn(),
      emitObjectsRemoved: jest.fn(),
      emitObjectsUpdated: jest.fn(),
    },
    store,
  };
};

type Core = ReturnType<typeof createCore>;

/**
 * An in-process server: every provider created from `factory` relays its document and awareness updates to the
 * other connected providers, synchronously and in order, like Hocuspocus does over one socket.
 * `drop()` cuts a peer off without a goodbye; `holdDocUpdates()` delays document updates only.
 */
const createRoom = () => {
  const peers = new Set<LinkedProvider>();
  let heldDocUpdates: (() => void)[] | null = null;

  class LinkedProvider implements ISyncProvider {
    readonly type = 'network' as const;
    readonly awareness: Awareness;

    constructor(readonly doc: Y.Doc) {
      this.awareness = new Awareness(doc);
      doc.on('update', this.onDocUpdate);
      this.awareness.on('update', this.onAwarenessUpdate);
    }

    private onDocUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === this || !peers.has(this)) return;
      const relay = () => peers.forEach(peer => peer !== this && Y.applyUpdate(peer.doc, update, peer));
      if (heldDocUpdates) {
        heldDocUpdates.push(relay);
      } else {
        relay();
      }
    };

    private onAwarenessUpdate = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (origin === this || !peers.has(this)) return;
      const update = encodeAwarenessUpdate(this.awareness, [...added, ...updated, ...removed]);
      peers.forEach(peer => peer !== this && applyAwarenessUpdate(peer.awareness, update, peer));
    };

    async connect() {
      peers.forEach(peer => {
        Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(peer.doc), this);
        Y.applyUpdate(peer.doc, Y.encodeStateAsUpdate(this.doc), peer);
        applyAwarenessUpdate(this.awareness, encodeAwarenessUpdate(peer.awareness, [...peer.awareness.getStates().keys()]), this);
        applyAwarenessUpdate(peer.awareness, encodeAwarenessUpdate(this.awareness, [...this.awareness.getStates().keys()]), peer);
      });
      peers.add(this);
    }
    disconnect() {
      peers.delete(this);
    }
    async reconnect() {
      this.disconnect();
      await this.connect();
    }
    destroy() {
      removeAwarenessStates(this.awareness, [this.doc.clientID], 'destroy');
      this.disconnect();
      this.doc.off('update', this.onDocUpdate);
      this.awareness.off('update', this.onAwarenessUpdate);
      this.awareness.destroy();
    }
  }

  const providers: LinkedProvider[] = [];
  const factory: ProviderFactory = {
    type: 'network',
    create: (_docName: string, doc: Y.Doc) => {
      const provider = new LinkedProvider(doc);
      providers.push(provider);
      return provider;
    },
  };
  return {
    factory,
    providers,
    drop: (provider: ISyncProvider) => peers.delete(provider as LinkedProvider),
    holdDocUpdates: () => {
      heldDocUpdates = [];
      return () => {
        const held = heldDocUpdates ?? [];
        heldDocUpdates = null;
        held.forEach(relay => relay());
      };
    },
  };
};

type Room = ReturnType<typeof createRoom>;

interface Peer {
  core: Core;
  map: UpmadeObjectMap<any>;
  provider: ISyncProvider;
  destroy: () => void;
}

/** A map wired like the engine's: the store reads it, and the reviver builds real objects from Yjs. */
const createMap = (userId: string) => {
  const core = createCore(userId);
  const map = new UpmadeObjectMap<any>();
  core.store.state.objects = map;
  return { core, map };
};

const toPeer = (room: Room, core: Core, map: UpmadeObjectMap<any>): Peer => {
  const provider = room.providers[room.providers.length - 1];
  let destroyed = false;
  return {
    core,
    map,
    provider,
    destroy: () => {
      if (!destroyed) {
        destroyed = true;
        map.destroy();
      }
    },
  };
};

const createPeer = async (room: Room, userId: string): Promise<Peer> => {
  const { core, map } = createMap(userId);
  await map.initialize(core as unknown as UpmadeCore, 'ws', { providers: [room.factory] });
  await map.whenNetworkSynced();
  map.setLocalUser({ id: userId, displayName: userId } as IUpmadeUser);
  return toPeer(room, core, map);
};

const FILL = { light: '#112233', dark: '#ddeeff' };

/** The viewport a stroke is drawn in: the brush passes its translate (divided by the scale) and scale to every path. */
interface View {
  translateX: number;
  translateY: number;
  scale: number;
}

const DEFAULT_VIEW: View = { translateX: 12.5, translateY: -7.25, scale: 2 };

/** Starts a stroke the way the brush does: a pending path at the next zIndex, marked as the active drawing object. */
const startStroke = (peer: Peer, points: number[][] = [[0, 0]], view: View = DEFAULT_VIEW): UpmadePath => {
  const path = UpmadePath.create(peer.core as unknown as UpmadeCore, {
    points,
    translateX: view.translateX,
    translateY: view.translateY,
    scale: view.scale,
    fill: FILL,
    strokeWidth: 6,
    opacity: 0.8,
  });
  path.isCompleted = false;
  peer.map.insert(path, { pending: true });
  peer.map.setActiveDrawingObject(path.id);
  return path;
};

/**
 * The next state of a stroke, built like the brush's `extendPath()`, and applied to the map. Like the brush, it passes
 * the viewport's translate, which the constructor offsets by the points' bounds, not the path's translate.
 */
const extendStroke = (peer: Peer, current: UpmadePath, ...points: number[][]): UpmadePath => {
  const path = new UpmadePath({
    points: [...current.points, ...points],
    translateX: current.options?.translateX,
    translateY: current.options?.translateY,
    scale: current.scale,
    fill: current.fill,
    strokeWidth: current.strokeWidth,
    opacity: current.opacity,
  });
  path._core = peer.core as unknown as UpmadeCore;
  path.id = current.id;
  path.workspaceId = current.workspaceId;
  path.userId = current.userId;
  path.zIndex = current.zIndex;
  path.opacity = current.opacity;
  path.isCompleted = false;
  peer.map.update(path);
  return path;
};

/** Grows a stroke by `count` points, one per move. */
const growStroke = (peer: Peer, current: UpmadePath, count: number): UpmadePath => {
  let path = current;
  for (let i = 0; i < count; i++) {
    const last = path.points[path.points.length - 1];
    path = extendStroke(peer, path, [last[0] + 1, last[1] + 0.5]);
  }
  return path;
};

/**
 * Finishes a stroke the way the brush does on pointer up: on top only when an object committed meanwhile has the same
 * zIndex (there are no selections in these tests).
 */
const finishStroke = (peer: Peer, id: string): UpmadePath => {
  const path = peer.map.findById(id) as UpmadePath;
  path.isCompleted = true;
  if (peer.map.some(object => object.id !== id && object.zIndex === path.zIndex)) {
    path.zIndex = UpmadeZOrderHelper.nextZIndex(peer.map.filter(object => object.id !== id));
  }
  peer.map.update(path);
  peer.map.commit(id);
  peer.map.setActiveDrawingObject(null);
  peer.map.stopUndoCapturing();
  return path;
};

const ydocOf = (map: UpmadeObjectMap<any>): Y.Doc => (map as unknown as { _ydoc: Y.Doc })._ydoc;
const objectsMapOf = (map: UpmadeObjectMap<any>) => ydocOf(map).getMap('objects');
const stateOf = (viewer: Peer, of: Peer) => viewer.map.awareness?.getStates().get(of.map.localClientId!);
const liveStrokeOf = (viewer: Peer, of: Peer): UpmadeLiveStroke | null | undefined => stateOf(viewer, of)?.[UPMADE_LIVE_STROKE_FIELD];
const remoteStroke = (peer: Peer, id: string) => peer.map.findRemotePendingById(id) as UpmadePath | undefined;
const EVERYWHERE = { x: -100_000, y: -100_000, z: 1, width: 200_000, height: 200_000 };

/** What a renderer and the awareness cursors read of a path to place it. */
const geometryOf = (path: UpmadePath) => ({
  translateX: path.translateX,
  translateY: path.translateY,
  scale: path.scale,
  x: path.x,
  y: path.y,
  width: path.width,
  height: path.height,
  d: path.d,
  viewBox: path.viewBox,
  transformationMatrix: path.transformationMatrix,
});

/** Times of the awareness messages a peer sends (its own state changes only). */
const recordShares = (peer: Peer) => {
  const times: number[] = [];
  peer.map.awareness!.on('update', (_change: unknown, origin: unknown) => {
    if (origin === 'local') {
      times.push(Date.now());
    }
  });
  return times;
};

/** The local state a peer sends with each of its awareness messages, as collaborators receive it. */
const recordStates = (peer: Peer) => {
  const states: Record<string, any>[] = [];
  const awareness = peer.map.awareness!;
  awareness.on('update', (_change: unknown, origin: unknown) => {
    if (origin === 'local') {
      states.push(JSON.parse(JSON.stringify(awareness.getLocalState())));
    }
  });
  return states;
};

/** Counts the document updates a peer produces or receives. */
const recordDocUpdates = (peer: Peer) => {
  const updates: unknown[] = [];
  ydocOf(peer.map).on('update', (_update: Uint8Array, origin: unknown) => updates.push(origin));
  return updates;
};

/** A payload as a client could share it by hand, valid unless `overrides` break it. */
const payloadOf = (overrides: Record<string, unknown> = {}) => ({
  id: 'HandMadeStroke01',
  v: 1,
  zIndex: 1,
  translateX: 0,
  translateY: 0,
  scale: 1,
  strokeWidth: 4,
  fill: FILL,
  opacity: 1,
  points: [0, 0, 1, 1],
  ...overrides,
});

/** IDs like the ones `ObjectHelper.generateUUID()` makes. */
const strokeIdOf = (n: number) => `FakeStroke${String(n).padStart(6, '0')}`;

/**
 * A client known only through awareness, e.g. one that shares whatever it wants: its messages reach `viewer` directly
 * (and, through the viewer's provider, the rest of the room).
 */
const createFakeClient = (viewer: Peer) => {
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  const send = () => applyAwarenessUpdate(viewer.map.awareness!, encodeAwarenessUpdate(awareness, [awareness.clientID]), 'fake client');
  return {
    clientId: awareness.clientID,
    share: (value: unknown) => {
      awareness.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, value);
      send();
    },
    leave: () => {
      removeAwarenessStates(awareness, [awareness.clientID], 'leave');
      send();
    },
    destroy: () => {
      awareness.destroy();
      doc.destroy();
    },
  };
};

type FakeClient = ReturnType<typeof createFakeClient>;

describe('UpmadeObjectMap strokes collaborators are drawing (real Yjs and awareness)', () => {
  let room: Room;
  let a: Peer;
  let b: Peer;
  const extraPeers: Peer[] = [];
  const fakeClients: FakeClient[] = [];

  const fakeClientOf = (viewer: Peer) => {
    const client = createFakeClient(viewer);
    fakeClients.push(client);
    return client;
  };

  beforeEach(async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    room = createRoom();
    a = await createPeer(room, 'alice');
    b = await createPeer(room, 'bob');
    // Past the awareness callback throttle of both maps.
    jest.advanceTimersByTime(1000);
  });

  afterEach(() => {
    fakeClients.forEach(client => client.destroy());
    fakeClients.length = 0;
    [a, b, ...extraPeers].forEach(peer => peer.destroy());
    extraPeers.length = 0;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('while a collaborator draws', () => {
    it('shows the stroke as it was started, with its points, geometry, zIndex, style and owner', () => {
      const path = startStroke(a, [[1, 2], [3.25, 4.5], [6, 8]]);
      jest.advanceTimersByTime(50);

      const shown = remoteStroke(b, path.id);
      expect(shown).toBeInstanceOf(UpmadePath);
      expect(shown).not.toBe(path);
      expect(shown).toMatchObject({
        id: path.id,
        points: [[1, 2], [3.25, 4.5], [6, 8]],
        zIndex: path.zIndex,
        scale: 2,
        strokeWidth: 6,
        fill: FILL,
        opacity: 0.8,
        userId: 'alice',
        workspaceId: 'ws',
        isCompleted: false,
      });
      expect(geometryOf(shown!)).toEqual(geometryOf(path));
      expect(b.map.isRemotePending(path.id)).toBe(true);
      expect(b.map.isRemotePendingTruncated(path.id)).toBe(false);
      expect(b.map.remotePendingObjects).toEqual([shown]);
    });

    it.each<[string, View]>([
      ['a translated viewport', { translateX: -340, translateY: 215.5, scale: 1 }],
      ['a zoomed out, translated viewport', { translateX: -1234.5, translateY: 987.25, scale: 0.37 }],
      ['a zoomed in viewport', { translateX: 40, translateY: -60, scale: 3.5 }],
    ])('places the stroke exactly where the collaborator\'s path is, in %s', (_label, view) => {
      const path = startStroke(a, [[100, 50], [130, 80]], view);
      let current = growStroke(a, path, 3);
      // The path's translate holds the viewport's offset by the points' bounds: given to the constructor again, it would
      // be offset a second time.
      const rebuilt = new UpmadePath({ points: current.points, translateX: current.translateX, translateY: current.translateY, scale: current.scale, strokeWidth: current.strokeWidth });
      expect(rebuilt.translateX).not.toBe(current.translateX);

      jest.advanceTimersByTime(50);
      expect(geometryOf(remoteStroke(b, path.id)!)).toEqual(geometryOf(current));

      current = growStroke(a, current, 4);
      jest.advanceTimersByTime(50);
      expect(geometryOf(remoteStroke(b, path.id)!)).toEqual(geometryOf(current));

      finishStroke(a, path.id);
      expect(geometryOf(b.map.findById(path.id) as UpmadePath)).toEqual(geometryOf(current));
    });

    it('keeps the stroke out of everything that reads or writes the workspace', () => {
      const bUpdates = recordDocUpdates(b);
      const path = startStroke(a, [[1, 2], [3, 4]]);
      growStroke(a, path, 5);
      jest.advanceTimersByTime(1000);
      expect(remoteStroke(b, path.id)!.points).toHaveLength(7);
      // The sender has it locally, in its queries.
      expect(a.map.query(EVERYWHERE).map(o => o.id)).toEqual([path.id]);

      expect(b.map.findById(path.id)).toBeUndefined();
      expect(b.map.allObjects()).toEqual([]);
      expect(b.map.filter(() => true)).toEqual([]);
      expect(b.map.query(EVERYWHERE)).toEqual([]);
      expect(b.map.some(() => true)).toBe(false);
      expect(b.map.totalCount).toBe(0);
      expect(b.map.isPending(path.id)).toBe(false);
      expect(objectsMapOf(b.map).has(path.id)).toBe(false);
      expect(objectsMapOf(a.map).has(path.id)).toBe(false);
      expect(bUpdates).toEqual([]);
      expect(b.map.undoManager!.undoStack).toHaveLength(0);
      expect(b.map.canUndo()).toBe(false);
      expect(b.core.engine.emitObjectsAdded).not.toHaveBeenCalled();
      expect(b.core.engine.emitObjectsUpdated).not.toHaveBeenCalled();
      expect(b.core.engine.emitObjectsChange).not.toHaveBeenCalled();
      expect(b.core.store.hasContentObjects).toBe(false);
    });

    it('does not show the local user their own stroke as a collaborator\'s', () => {
      const path = startStroke(a);
      growStroke(a, path, 3);
      jest.advanceTimersByTime(1000);

      expect(a.map.remotePendingObjects).toEqual([]);
      expect(a.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(a.map.findById(path.id)).toBeDefined();
    });

    it('rerenders and tells the objects change subscribers whenever the shown stroke changes', () => {
      const onObjectsChange = jest.fn();
      b.map.onObjectsChange(onObjectsChange);

      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      expect(b.core.rerender).toHaveBeenCalledTimes(1);
      expect(onObjectsChange).toHaveBeenCalledTimes(1);

      growStroke(a, path, 3);
      jest.advanceTimersByTime(50);
      expect(b.core.rerender).toHaveBeenCalledTimes(2);
      expect(onObjectsChange).toHaveBeenCalledTimes(2);
    });

    it('rounds shared points to 2 decimals', () => {
      const path = startStroke(a, [[1.23456, -9.87654]]);
      jest.advanceTimersByTime(50);

      expect(remoteStroke(b, path.id)!.points).toEqual([[1.23, -9.88]]);
      // The sender keeps its exact points.
      expect((a.map.findById(path.id) as UpmadePath).points).toEqual([[1.23456, -9.87654]]);
    });

    it('shows the strokes of several collaborators at once', async () => {
      const c = await createPeer(room, 'carol');
      extraPeers.push(c);

      const fromA = startStroke(a, [[0, 0]]);
      const fromC = startStroke(c, [[50, 50]]);
      jest.advanceTimersByTime(50);

      expect(b.map.remotePendingObjects.map(o => o.id).sort()).toEqual([fromA.id, fromC.id].sort());
      expect(remoteStroke(b, fromA.id)!.userId).toBe('alice');
      expect(remoteStroke(b, fromC.id)!.userId).toBe('carol');
      expect(remoteStroke(a, fromC.id)).toBeDefined();
      expect(remoteStroke(c, fromA.id)).toBeDefined();
    });
  });

  describe('sharing a stroke while it grows', () => {
    it('shares a stroke first 50 ms after it starts, with the active drawing object in the same message', () => {
      const states = recordStates(a);
      const onObjectsChange = jest.fn();
      b.map.onObjectsChange(onObjectsChange);
      const path = startStroke(a);

      jest.advanceTimersByTime(49);
      expect(states).toEqual([]);
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(stateOf(b, a)!.activeObjectId).toBeUndefined();

      jest.advanceTimersByTime(1);

      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({ activeObjectId: path.id, [UPMADE_LIVE_STROKE_FIELD]: expect.objectContaining({ id: path.id, v: 0 }) });
      expect(remoteStroke(b, path.id)).toBeDefined();
      expect(onObjectsChange).toHaveBeenCalledTimes(1);
    });

    it('shares the start after 50 ms and later moves at most once per 50 ms, never synchronously', () => {
      const shares = recordShares(a);
      const path = startStroke(a);
      expect(shares).toEqual([]);
      jest.advanceTimersByTime(50);
      // One message with the stroke and the active drawing object.
      expect(shares).toEqual([1_001_050]);
      shares.length = 0;

      let current = path;
      for (let i = 0; i < 50; i++) {
        const before = shares.length;
        current = growStroke(a, current, 1);
        expect(shares).toHaveLength(before);
        jest.advanceTimersByTime(10);
      }

      expect(shares).toHaveLength(10);
      shares.slice(1).forEach((time, i) => expect(time - shares[i]).toBeGreaterThanOrEqual(50));
      expect(remoteStroke(b, path.id)!.points).toEqual(current.points);
    });

    it('shares the latest state of the stroke after a burst of moves', () => {
      const path = startStroke(a);
      let current = path;
      for (let i = 0; i < 4; i++) {
        current = growStroke(a, current, 1);
        jest.advanceTimersByTime(10);
      }
      expect(remoteStroke(b, path.id)).toBeUndefined();

      jest.advanceTimersByTime(10);

      expect(remoteStroke(b, path.id)!.points).toEqual(current.points);
      expect(liveStrokeOf(b, a)!.v).toBe(4);
    });

    it('shares a stroke that grows after a pause on the next tick', () => {
      const shares = recordShares(a);
      const path = startStroke(a);
      jest.advanceTimersByTime(5000);
      shares.length = 0;

      growStroke(a, path, 1);
      expect(shares).toHaveLength(0);
      jest.advanceTimersByTime(0);

      expect(shares).toHaveLength(1);
      expect(remoteStroke(b, path.id)!.points).toHaveLength(2);
    });

    it.each([
      [1, 50],
      [400, 100],
      [1000, 250],
      [4000, 250],
    ])('shares a stroke of %i points first after 50 ms, then at most every %i ms', (pointCount, interval) => {
      const points = Array.from({ length: pointCount }, (_, i) => [i, i % 7]);
      const shares = recordShares(a);
      const path = startStroke(a, points);
      const start = Date.now();

      let current = path;
      for (let elapsed = 0; elapsed < 1000; elapsed += 10) {
        current = growStroke(a, current, 1);
        jest.advanceTimersByTime(10);
      }

      expect(shares.length).toBeGreaterThan(1);
      expect(shares[0] - start).toBe(50);
      shares.slice(1).forEach((time, i) => expect(time - shares[i]).toBeGreaterThanOrEqual(interval));
      expect(shares.length).toBeLessThanOrEqual(1 + Math.ceil((1000 - 50) / interval));
    });

    it('shares at most 5000 points of a longer stroke, marked as truncated', () => {
      const points = Array.from({ length: 5003 }, (_, i) => [i, 0]);
      const path = startStroke(a, points);
      jest.advanceTimersByTime(50);

      expect(liveStrokeOf(b, a)!.points).toHaveLength(10_000);
      expect(liveStrokeOf(b, a)!.truncated).toBe(true);
      expect(remoteStroke(b, path.id)!.points).toHaveLength(5000);
      expect(remoteStroke(b, path.id)!.points[4999]).toEqual([4999, 0]);
      expect(b.map.isRemotePendingTruncated(path.id)).toBe(true);
    });

    it('stops sending a stroke that grows past 5000 points, but keeps sending the cursor, until it is finished', () => {
      const path = startStroke(a, Array.from({ length: 4999 }, (_, i) => [i, 0]));
      jest.advanceTimersByTime(50);
      expect(liveStrokeOf(b, a)).not.toHaveProperty('truncated');
      expect(b.map.isRemotePendingTruncated(path.id)).toBe(false);

      let current = growStroke(a, path, 2);
      jest.advanceTimersByTime(250);
      const truncated = liveStrokeOf(b, a)!;
      expect(truncated).toMatchObject({ v: 2, truncated: true });
      expect(truncated.points).toHaveLength(10_000);
      expect(b.map.isRemotePendingTruncated(path.id)).toBe(true);
      const shown = remoteStroke(b, path.id);
      const onObjectsChange = jest.fn();
      b.map.onObjectsChange(onObjectsChange);
      const states = recordStates(a);

      // Points past the shared ones change nothing collaborators see: no message.
      current = growStroke(a, current, 5);
      jest.advanceTimersByTime(1000);
      expect(states).toEqual([]);

      // The cursor still goes out, with the shared stroke in the version receivers show.
      current = growStroke(a, current, 1);
      a.map.updateCursorPosition(5007, 3.5);
      jest.advanceTimersByTime(250);

      expect(states).toHaveLength(1);
      expect(states[0].cursor).toEqual({ x: 5007, y: 3.5 });
      expect(states[0][UPMADE_LIVE_STROKE_FIELD]).toEqual(truncated);
      expect(stateOf(b, a)!.cursor).toEqual({ x: 5007, y: 3.5 });
      expect(remoteStroke(b, path.id)).toBe(shown);
      expect(b.map.isRemotePendingTruncated(path.id)).toBe(true);
      expect(onObjectsChange).not.toHaveBeenCalled();

      finishStroke(a, path.id);

      expect((b.map.findById(path.id) as UpmadePath).points).toEqual(current.points);
      expect(current.points).toHaveLength(5007);
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.isRemotePendingTruncated(path.id)).toBe(false);
    });

    it('sends cursor moves during the stroke with the next share, not as messages of their own', () => {
      const path = startStroke(a);
      const shares = recordShares(a);

      let current = path;
      for (let i = 1; i <= 4; i++) {
        current = growStroke(a, current, 1);
        a.map.updateCursorPosition(i * 10, i * 20);
        jest.advanceTimersByTime(10);
      }
      expect(shares).toHaveLength(0);
      expect(stateOf(b, a)!.cursor).toBeUndefined();

      jest.advanceTimersByTime(10);

      expect(shares).toHaveLength(1);
      expect(stateOf(b, a)!.cursor).toEqual({ x: 40, y: 80 });
      expect(remoteStroke(b, path.id)!.points).toEqual(current.points);
    });

    it('sends a cursor move without a stroke change as one throttled share, and keeps the shown stroke', () => {
      const path = startStroke(a);
      growStroke(a, path, 2);
      jest.advanceTimersByTime(50);
      const shown = remoteStroke(b, path.id);
      const shares = recordShares(a);

      a.map.updateCursorPosition(5, 5);
      a.map.updateCursorPosition(6, 6);
      expect(shares).toHaveLength(0);
      jest.advanceTimersByTime(50);

      expect(shares).toHaveLength(1);
      expect(stateOf(b, a)!.cursor).toEqual({ x: 6, y: 6 });
      expect(remoteStroke(b, path.id)).toBe(shown);
    });

    it('sends a cleared cursor with the next share', () => {
      const path = startStroke(a);
      a.map.updateCursorPosition(1, 1);
      jest.advanceTimersByTime(50);
      expect(stateOf(b, a)!.cursor).toEqual({ x: 1, y: 1 });
      const shares = recordShares(a);

      a.map.clearCursorPosition();
      expect(stateOf(b, a)!.cursor).toEqual({ x: 1, y: 1 });
      jest.advanceTimersByTime(50);

      expect(shares).toHaveLength(1);
      expect(stateOf(b, a)!.cursor).toBeNull();
      expect(remoteStroke(b, path.id)).toBeDefined();
    });

    it('sends everything the sender shares meanwhile with the stroke\'s throttled shares, then with the message that ends it', () => {
      const agent: UpmadeAwarenessAgent = {
        id: 'agent-1',
        name: 'Helper',
        color: '#ff0000',
        status: null,
        visible: true,
        activeAction: null,
        queueLength: 0,
        position: { x: 1, y: 2 },
        attachedTo: null,
        isPressed: false,
        pressCount: 0,
        selectedObjectIds: [],
        claimedObjectIds: [],
      };
      const states = recordStates(a);
      const path = startStroke(a);
      a.map.setLocalAgents([agent]);
      a.map.setLocalStatus('drawing');
      a.map.updateCursorPosition(10, 20);
      a.map.setLocalTextCaret({ objectId: 'text0001', head: 3 });
      a.map.setLocalSelectionBox({ x: 1, y: 2, width: 3, height: 4 });
      a.map.setLocalUser({ id: 'alice', displayName: 'Alice' } as IUpmadeUser);
      expect(states).toEqual([]);

      jest.advanceTimersByTime(50);

      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({
        agents: [agent],
        status: 'drawing',
        cursor: { x: 10, y: 20 },
        activeObjectId: path.id,
        textCaret: { objectId: 'text0001', head: 3 },
        selectionBox: { x: 1, y: 2, width: 3, height: 4 },
        user: expect.objectContaining({ id: 'alice', displayName: 'Alice' }),
        [UPMADE_LIVE_STROKE_FIELD]: expect.objectContaining({ id: path.id, v: 0 }),
      });
      expect(stateOf(b, a)).toMatchObject({ agents: [agent], status: 'drawing', cursor: { x: 10, y: 20 }, activeObjectId: path.id });

      // Every move changes the stroke, the cursor and more: one message per 50 ms, each one a share of the stroke.
      let current = path;
      for (let i = 1; i <= 20; i++) {
        current = growStroke(a, current, 1);
        a.map.updateCursorPosition(i, i);
        a.map.setLocalStatus(`step ${i}`);
        a.map.setActiveDrawingObject(path.id);
        a.map.clearLocalSelectionBox();
        a.map.setLocalAgents(i % 2 ? null : [agent]);
        jest.advanceTimersByTime(10);
      }

      expect(states).toHaveLength(5);
      states.forEach(state => expect(state[UPMADE_LIVE_STROKE_FIELD]).toEqual(expect.objectContaining({ id: path.id })));
      expect(stateOf(b, a)).toMatchObject({ cursor: { x: 20, y: 20 }, status: 'step 20', activeObjectId: path.id, selectionBox: null, agents: [agent] });
      expect(remoteStroke(b, path.id)!.points).toEqual(current.points);

      // Changes after the last share go out with the stroke's end, in one message.
      a.map.setLocalStatus('done');
      a.map.updateCursorPosition(99, 98);
      a.map.commit(path.id);

      expect(states).toHaveLength(6);
      expect(states[5]).toMatchObject({ status: 'done', cursor: { x: 99, y: 98 }, [UPMADE_LIVE_STROKE_FIELD]: null });
      expect(stateOf(b, a)).toMatchObject({ status: 'done', cursor: { x: 99, y: 98 } });

      // Without a stroke, each one is a message of its own again, right away.
      a.map.setActiveDrawingObject(null);
      a.map.setLocalStatus('idle');
      a.map.setLocalAgents(null);
      a.map.updateCursorPosition(1, 1);
      a.map.setLocalSelectionBox({ x: 0, y: 0, width: 1, height: 1 });
      a.map.setLocalTextCaret(null);

      expect(states).toHaveLength(12);
      expect(stateOf(b, a)).toMatchObject({ activeObjectId: null, status: 'idle', agents: null, cursor: { x: 1, y: 1 }, selectionBox: { x: 0, y: 0, width: 1, height: 1 }, textCaret: null });
      jest.advanceTimersByTime(1000);
      expect(states).toHaveLength(12);
    });

    it('sends cursor moves right away again once the stroke is finished', () => {
      const path = startStroke(a);
      finishStroke(a, path.id);
      const shares = recordShares(a);

      a.map.updateCursorPosition(3, 4);

      expect(shares).toHaveLength(1);
      expect(stateOf(b, a)!.cursor).toEqual({ x: 3, y: 4 });
    });

    it('keeps sharing the stroke when the sender reloads from Yjs mid-stroke', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);

      a.map.loadFromYjs();
      const current = growStroke(a, path, 2);
      jest.advanceTimersByTime(50);

      expect(a.map.isPending(path.id)).toBe(true);
      expect(remoteStroke(b, path.id)!.points).toEqual(current.points);
    });

    it('gives the stroke up when the sender resets the map', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      expect(remoteStroke(b, path.id)).toBeDefined();

      a.map.reset();

      expect(liveStrokeOf(b, a)).toEqual({ id: path.id, discarded: true });
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(objectsMapOf(b.map).has(path.id)).toBe(false);
    });
  });

  describe('when the collaborator finishes the stroke', () => {
    it('replaces the shown stroke with the finished one from Yjs, with all its points, reported as added', () => {
      const path = startStroke(a, [[0, 0]]);
      let current = growStroke(a, path, 5);
      jest.advanceTimersByTime(50);
      // Moves right before pointer up are not shared, but committed.
      current = growStroke(a, current, 3);
      expect(remoteStroke(b, path.id)!.points).toHaveLength(6);

      finishStroke(a, path.id);

      expect(liveStrokeOf(b, a)).toBeNull();
      const committed = b.map.findById(path.id) as UpmadePath;
      expect(committed).toBeInstanceOf(UpmadePath);
      expect(committed.points).toEqual(current.points);
      expect(committed.isCompleted).toBe(true);
      expect(committed.zIndex).toBe(path.zIndex);
      expect(committed.userId).toBe('alice');
      expect(objectsMapOf(b.map).get(path.id)).toEqual(expect.objectContaining({ id: path.id, points: current.points }));
      expect(b.map.allObjects().filter(o => o.id === path.id)).toHaveLength(1);
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.isRemotePending(path.id)).toBe(false);
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(b.core.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(b.core.engine.emitObjectsAdded).toHaveBeenCalledWith([committed]);
      expect(b.core.engine.emitObjectsUpdated).not.toHaveBeenCalled();
      expect(b.map.undoManager!.undoStack).toHaveLength(0);
    });

    it('stops sharing the stroke right after writing it', () => {
      const path = startStroke(a);
      growStroke(a, path, 3);
      jest.advanceTimersByTime(50);

      a.map.commit(path.id);

      expect(a.map.awareness!.getLocalState()![UPMADE_LIVE_STROKE_FIELD]).toBeNull();
      expect(liveStrokeOf(b, a)).toBeNull();
      expect(a.map.isPending(path.id)).toBe(false);
    });

    it('sends the latest cursor with the message that stops sharing the stroke', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      a.map.updateCursorPosition(7, 8);
      const shares = recordShares(a);

      a.map.commit(path.id);

      expect(shares).toHaveLength(1);
      expect(stateOf(b, a)!.cursor).toEqual({ x: 7, y: 8 });
      expect(liveStrokeOf(b, a)).toBeNull();
    });

    it('does not share again after the stroke is written', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      growStroke(a, path, 3);
      a.map.commit(path.id);
      const shares = recordShares(a);

      jest.advanceTimersByTime(1000);

      expect(shares).toHaveLength(0);
      expect(liveStrokeOf(b, a)).toBeNull();
    });

    it('sends a stroke finished within its first 50 ms through Yjs only, with the fields set meanwhile', () => {
      const states = recordStates(a);
      const path = startStroke(a);
      const current = growStroke(a, path, 2);
      a.map.updateCursorPosition(2, 1);
      jest.advanceTimersByTime(30);

      a.map.commit(path.id);

      // One message for the fields set meanwhile; the stroke field is never set.
      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({ cursor: { x: 2, y: 1 }, activeObjectId: path.id });
      states.forEach(state => expect(state).not.toHaveProperty(UPMADE_LIVE_STROKE_FIELD));
      expect((b.map.findById(path.id) as UpmadePath).points).toEqual(current.points);
      expect(b.map.remotePendingObjects).toEqual([]);
      jest.advanceTimersByTime(1000);
      expect(states).toHaveLength(1);
    });

    it('lets the collaborator undo the whole stroke in one step, for everyone', () => {
      const path = startStroke(a);
      growStroke(a, path, 10);
      jest.advanceTimersByTime(200);
      finishStroke(a, path.id);
      expect(a.map.undoManager!.undoStack).toHaveLength(1);

      a.map.undo();

      expect(a.map.findById(path.id)).toBeUndefined();
      expect(b.map.findById(path.id)).toBeUndefined();
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(objectsMapOf(b.map).has(path.id)).toBe(false);
      expect(b.core.engine.emitObjectsRemoved).toHaveBeenCalledWith([{ id: path.id }]);
      expect(a.map.canUndo()).toBe(false);
    });

    it('keeps the finished stroke once the grace period of a released stroke would have passed', () => {
      const path = startStroke(a);
      growStroke(a, path, 3);
      jest.advanceTimersByTime(50);
      finishStroke(a, path.id);
      const committed = b.map.findById(path.id);

      jest.advanceTimersByTime(5000);

      expect(b.map.findById(path.id)).toBe(committed);
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(b.core.engine.emitObjectsRemoved).not.toHaveBeenCalled();
    });

    it('keeps the stroke shown when the finished stroke arrives after the message that stops sharing it', () => {
      const path = startStroke(a);
      const current = growStroke(a, path, 3);
      jest.advanceTimersByTime(50);
      const releaseDocUpdates = room.holdDocUpdates();

      finishStroke(a, path.id);
      expect(liveStrokeOf(b, a)).toBeNull();
      jest.advanceTimersByTime(500);
      expect(remoteStroke(b, path.id)!.points).toEqual(current.points);
      expect(b.map.findById(path.id)).toBeUndefined();

      releaseDocUpdates();

      expect(b.map.findById(path.id)).toBeInstanceOf(UpmadePath);
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.core.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
      expect(b.core.engine.emitObjectsUpdated).not.toHaveBeenCalled();
      // The grace timer of the released stroke does not remove the finished one.
      jest.advanceTimersByTime(1000);
      expect(b.map.findById(path.id)).toBeDefined();
      expect(b.map.allObjects()).toHaveLength(1);
    });

    it('keeps the last 3 strokes of a collaborator waiting for their finished versions, and drops older ones at once', () => {
      const releaseDocUpdates = room.holdDocUpdates();
      const draw = (x: number) => {
        const stroke = startStroke(a, [[x, x]]);
        jest.advanceTimersByTime(50);
        expect(remoteStroke(b, stroke.id)).toBeDefined();
        finishStroke(a, stroke.id);
        return stroke;
      };
      const shownIds = () => b.map.remotePendingObjects.map(o => o.id).sort();

      // Finished at 50, 200, 350 and 500 ms: each waits 1000 ms for its finished version.
      const first = draw(0);
      jest.advanceTimersByTime(100);
      const second = draw(100);
      jest.advanceTimersByTime(100);
      const third = draw(200);
      expect(shownIds()).toEqual([first.id, second.id, third.id].sort());
      jest.advanceTimersByTime(100);
      const fourth = draw(300);

      // The first one goes at once, long before its grace period is over.
      expect(remoteStroke(b, first.id)).toBeUndefined();
      expect(shownIds()).toEqual([second.id, third.id, fourth.id].sort());
      jest.advanceTimersByTime(699);
      expect(remoteStroke(b, second.id)).toBeDefined();
      jest.advanceTimersByTime(1);
      expect(shownIds()).toEqual([third.id, fourth.id].sort());
      jest.advanceTimersByTime(150);
      expect(shownIds()).toEqual([fourth.id]);
      jest.advanceTimersByTime(150);
      expect(b.map.remotePendingObjects).toEqual([]);

      releaseDocUpdates();

      [first, second, third, fourth].forEach(stroke => expect(b.map.findById(stroke.id)).toBeInstanceOf(UpmadePath));
    });

    it('keeps the strokes of different collaborators waiting for their finished versions', async () => {
      const c = await createPeer(room, 'carol');
      extraPeers.push(c);
      room.holdDocUpdates();
      const fromA = startStroke(a, [[0, 0]]);
      const fromC = startStroke(c, [[50, 50]]);
      jest.advanceTimersByTime(50);

      finishStroke(a, fromA.id);
      finishStroke(c, fromC.id);

      expect(b.map.remotePendingObjects.map(o => o.id).sort()).toEqual([fromA.id, fromC.id].sort());
      jest.advanceTimersByTime(1000);
      expect(b.map.remotePendingObjects).toEqual([]);
    });

    it('stops sharing the stroke only after the Yjs write went out when committed inside a transaction', () => {
      const path = startStroke(a);
      growStroke(a, path, 3);
      jest.advanceTimersByTime(50);
      const log: string[] = [];
      const visibleOnB = () => !!b.map.findById(path.id) || !!b.map.findRemotePendingById(path.id);
      b.map.onObjectsChange(() => log.push(`objects ${visibleOnB()}`));
      b.map.awareness!.on('change', () => log.push(`awareness ${liveStrokeOf(b, a) === null ? 'cleared' : 'stroke'} ${visibleOnB()}`));
      let sharedInside: unknown;

      a.map.transaction(() => {
        const finished = a.map.findById(path.id) as UpmadePath;
        finished.isCompleted = true;
        a.map.update(finished);
        a.map.commit(path.id);
        sharedInside = a.map.awareness!.getLocalState()![UPMADE_LIVE_STROKE_FIELD];
        expect(b.map.findById(path.id)).toBeUndefined();
      });

      expect(sharedInside).toEqual(expect.objectContaining({ id: path.id }));
      expect(log).toEqual(['objects true', 'awareness cleared true']);
      expect(b.map.findById(path.id)).toBeDefined();
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(a.map.awareness!.getLocalState()![UPMADE_LIVE_STROKE_FIELD]).toBeNull();
    });

    it('stops sharing the stroke only after the Yjs write went out when committed from a Yjs observer', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      const log: string[] = [];
      b.map.onObjectsChange(() => log.push(`objects ${!!b.map.findById(path.id)}`));
      b.map.awareness!.on('change', () => log.push(`awareness ${liveStrokeOf(b, a) === null ? 'cleared' : 'stroke'} ${!!b.map.findById(path.id)}`));
      a.map.onLocalObjectsChange(keys => {
        if (keys.has('trigger')) {
          a.map.commit(path.id);
        }
      });

      const trigger = UpmadePath.create(a.core as unknown as UpmadeCore, { points: [[0, 0]] });
      trigger.id = 'trigger';
      a.map.insert(trigger);

      // The first update carries both writes: Yjs encodes everything stored since the transaction began.
      expect(log).toEqual(['objects true', 'awareness cleared true']);
      expect(b.map.findById('trigger')).toBeDefined();
      expect(b.map.findById(path.id)).toBeDefined();
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
    });
    it('keeps an awareness change made after the stroke ended, when the end waits for a Yjs observer to finish', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      // Changed while drawing: held back until the next share or the end of the stroke.
      a.map.setLocalStatus('drawing');
      a.map.updateCursorPosition(1, 2);
      a.map.onLocalObjectsChange(keys => {
        if (keys.has('trigger')) {
          a.map.commit(path.id);
          // The stroke has ended, so these are written right away, before the deferred end goes out.
          a.map.setLocalStatus('idle');
          a.map.updateCursorPosition(7, 8);
        }
      });

      const trigger = UpmadePath.create(a.core as unknown as UpmadeCore, { points: [[0, 0]] });
      trigger.id = 'trigger';
      a.map.insert(trigger);

      expect(a.map.awareness!.getLocalState()).toMatchObject({ status: 'idle', cursor: { x: 7, y: 8 }, [UPMADE_LIVE_STROKE_FIELD]: null });
      expect(stateOf(b, a)).toMatchObject({ status: 'idle', cursor: { x: 7, y: 8 }, [UPMADE_LIVE_STROKE_FIELD]: null });
      expect(b.map.findById(path.id)).toBeDefined();
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
    });
  });

  describe('when the collaborator gives the stroke up', () => {
    it('drops the stroke at once, in the message that clears the active drawing object, without writing it', () => {
      const bUpdates = recordDocUpdates(b);
      const aUpdates = recordDocUpdates(a);
      const onObjectsChange = jest.fn();
      b.map.onObjectsChange(onObjectsChange);
      const path = startStroke(a);
      growStroke(a, path, 3);
      jest.advanceTimersByTime(50);
      expect(remoteStroke(b, path.id)).toBeDefined();
      onObjectsChange.mockClear();
      b.core.rerender.mockClear();
      const states = recordStates(a);

      a.map.discard(path.id);

      expect(states).toEqual([expect.objectContaining({ activeObjectId: null, [UPMADE_LIVE_STROKE_FIELD]: { id: path.id, discarded: true } })]);
      expect(liveStrokeOf(b, a)).toEqual({ id: path.id, discarded: true });
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.isRemotePending(path.id)).toBe(false);
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(onObjectsChange).toHaveBeenCalledTimes(1);
      expect(b.core.rerender).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(1000);

      expect(onObjectsChange).toHaveBeenCalledTimes(1);
      expect(b.core.rerender).toHaveBeenCalledTimes(1);
      expect(states).toHaveLength(1);
      expect(b.map.findById(path.id)).toBeUndefined();
      expect(objectsMapOf(b.map).has(path.id)).toBe(false);
      expect(objectsMapOf(a.map).has(path.id)).toBe(false);
      expect(bUpdates).toEqual([]);
      expect(aUpdates).toEqual([]);
      expect(b.core.engine.emitObjectsAdded).not.toHaveBeenCalled();
      expect(b.core.engine.emitObjectsRemoved).not.toHaveBeenCalled();
    });

    it('never sends a stroke given up within its first 50 ms (e.g. the first finger of a pinch)', () => {
      const states = recordStates(a);
      const onObjectsChange = jest.fn();
      b.map.onObjectsChange(onObjectsChange);
      const path = startStroke(a);
      growStroke(a, path, 2);
      a.map.updateCursorPosition(4, 4);
      jest.advanceTimersByTime(40);

      a.map.discard(path.id);
      jest.advanceTimersByTime(1000);

      states.forEach(state => expect(state).not.toHaveProperty(UPMADE_LIVE_STROKE_FIELD));
      expect(JSON.stringify(states)).not.toContain(path.id);
      expect(stateOf(b, a)).not.toHaveProperty(UPMADE_LIVE_STROKE_FIELD);
      expect(stateOf(b, a)!.cursor).toEqual({ x: 4, y: 4 });
      expect(stateOf(b, a)!.activeObjectId ?? null).toBeNull();
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(onObjectsChange).not.toHaveBeenCalled();
      expect(b.core.rerender).not.toHaveBeenCalled();
    });

    it('drops nothing after the receiver is destroyed during the grace period', () => {
      const errors = jest.spyOn(console, 'error');
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      room.holdDocUpdates();
      finishStroke(a, path.id);
      expect(remoteStroke(b, path.id)).toBeDefined();
      b.destroy();
      b.core.rerender.mockClear();

      jest.advanceTimersByTime(1000);

      expect(b.core.rerender).not.toHaveBeenCalled();
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(errors).not.toHaveBeenCalled();
    });

    it('shows the next stroke while the given-up one is gone', () => {
      const first = startStroke(a, [[0, 0]]);
      jest.advanceTimersByTime(50);
      a.map.discard(first.id);
      expect(remoteStroke(b, first.id)).toBeUndefined();

      const second = startStroke(a, [[100, 100]]);
      jest.advanceTimersByTime(50);

      expect(remoteStroke(b, second.id)).toBeDefined();
      expect(b.map.remotePendingObjects.map(o => o.id)).toEqual([second.id]);
    });

    it('drops a removed stroke at once and writes nothing', () => {
      const bUpdates = recordDocUpdates(b);
      const path = startStroke(a);
      jest.advanceTimersByTime(50);

      a.map.remove(o => o.id === path.id);

      expect(liveStrokeOf(b, a)).toEqual({ id: path.id, discarded: true });
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(objectsMapOf(a.map).has(path.id)).toBe(false);
      jest.advanceTimersByTime(1000);
      expect(b.map.findById(path.id)).toBeUndefined();
      expect(bUpdates).toEqual([]);
    });

    it('ignores a discard marker for a stroke another collaborator is drawing', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      const shown = remoteStroke(b, path.id);

      fakeClientOf(b).share({ id: path.id, discarded: true });

      expect(remoteStroke(b, path.id)).toBe(shown);
      jest.advanceTimersByTime(1000);
      expect(remoteStroke(b, path.id)).toBe(shown);
    });
  });

  describe('payloads that are outdated or not the collaborator\'s to show', () => {
    it('ignores a replayed payload of a stroke that is in Yjs already', () => {
      const path = startStroke(a);
      growStroke(a, path, 3);
      jest.advanceTimersByTime(50);
      const shared = structuredClone(liveStrokeOf(b, a)!);
      finishStroke(a, path.id);
      const committed = b.map.findById(path.id);
      b.core.rerender.mockClear();

      a.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, shared);
      a.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, { ...shared, v: shared.v + 1, points: [0, 0, 500, 500] });

      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(b.map.findById(path.id)).toBe(committed);
      expect(b.core.rerender).not.toHaveBeenCalled();
      expect(b.core.engine.emitObjectsUpdated).not.toHaveBeenCalled();
    });

    it('ignores a payload with the ID of an object of the receiver', () => {
      const own = startStroke(b, [[9, 9]]);
      finishStroke(b, own.id);

      a.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, payloadOf({ id: own.id, zIndex: 99 }));

      expect(b.map.findRemotePendingById(own.id)).toBeUndefined();
      expect((b.map.findById(own.id) as UpmadePath).points).toEqual([[9, 9]]);
    });

    it('ignores a payload with the ID of a stroke another collaborator is drawing', async () => {
      const c = await createPeer(room, 'carol');
      extraPeers.push(c);
      const path = startStroke(a, [[1, 1]]);
      jest.advanceTimersByTime(50);
      const shared = structuredClone(liveStrokeOf(b, a)!);

      c.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, { ...shared, v: shared.v + 5, points: [400, 400, 500, 500] });

      expect(remoteStroke(b, path.id)!.points).toEqual([[1, 1]]);
      expect(remoteStroke(b, path.id)!.userId).toBe('alice');

      finishStroke(a, path.id);
      expect(b.map.findById(path.id)).toBeDefined();
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      // The other claim is outdated now too.
      c.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, { ...shared, v: shared.v + 6 });
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
    });

    it.each<[string, Record<string, unknown>]>([
      ['a NaN point', { points: [0, 0, NaN, 1] }],
      ['an infinite point', { points: [0, 0, Infinity, 1] }],
      ['a point of 1e308', { points: [0, 0, 1e308, 1] }],
      ['a point beyond 1e9', { points: [0, 0, 1, -1.000001e9] }],
      ['a point that is a string', { points: [0, 0, '1', 1] }],
      ['a point that is null', { points: [0, 0, null, 1] }],
      ['an odd number of coordinates', { points: [0, 0, 1] }],
      ['no points', { points: [] }],
      ['points that are not an array', { points: '0,0,1,1' }],
      ['points that are an array-like object', { points: { 0: 1, 1: 2, length: 2 } }],
      ['more than 5000 points', { points: new Array(10_002).fill(1) }],
      ['a fill that is a string', { fill: '#000000' }],
      ['a fill that is an array', { fill: ['#000000', '#ffffff'] }],
      ['a fill without a dark color', { fill: { light: '#000000' } }],
      ['a fill with a color that is not a string', { fill: { light: '#000000', dark: 1 } }],
      ['a fill with an overlong color', { fill: { light: 'x'.repeat(129), dark: '#ffffff' } }],
      ['a fill with an overlong key', { fill: { light: '#000', dark: '#fff', ['k'.repeat(129)]: '#000' } }],
      ['a fill with too many keys', { fill: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i === 0 ? 'light' : i === 1 ? 'dark' : `k${i}`, '#000'])) }],
      ['a huge stroke width', { strokeWidth: 1e9 }],
      ['a stroke width just above 10000', { strokeWidth: 10_000.5 }],
      ['a stroke width of zero', { strokeWidth: 0 }],
      ['a negative stroke width', { strokeWidth: -4 }],
      ['a stroke width that is a string', { strokeWidth: '4' }],
      ['no id', { id: undefined }],
      ['an empty id', { id: '' }],
      ['an id that is a number', { id: 7 }],
      ['an id shorter than 8 characters', { id: 'abc1234' }],
      ['an overlong id', { id: 'x'.repeat(65) }],
      ['the id of a line marker', { id: 'arrow-end-abc' }],
      ['the id "origin"', { id: 'origin' }],
      ['an id with a dash', { id: 'stroke-0001' }],
      ['an id with a space', { id: 'stroke 0001' }],
      ['an id with a quote', { id: 'stroke"0001' }],
      ['an id with a non-ASCII letter', { id: 'strokeé0001' }],
      ['no version', { v: undefined }],
      ['a negative version', { v: -1 }],
      ['a fractional version', { v: 1.5 }],
      ['a zIndex that is a string', { zIndex: '3' }],
      ['a zIndex of 1e300', { zIndex: 1e300 }],
      ['a zIndex of 2^31', { zIndex: 2 ** 31 }],
      ['a zIndex of -2^31', { zIndex: -(2 ** 31) }],
      ['an infinite zIndex', { zIndex: Infinity }],
      ['a NaN zIndex', { zIndex: NaN }],
      ['a translation that is not finite', { translateX: Infinity }],
      ['a translation of 2e9', { translateX: 2e9 }],
      ['a translation of -2e9', { translateY: -2e9 }],
      ['a translation that is a string', { translateY: '0' }],
      ['a scale of zero', { scale: 0 }],
      ['a negative scale', { scale: -1 }],
      ['a scale of 1e7', { scale: 1e7 }],
      ['a scale below 1e-6', { scale: 1e-7 }],
      ['an opacity above 1', { opacity: 2 }],
      ['a negative opacity', { opacity: -0.1 }],
      ['a NaN opacity', { opacity: NaN }],
      ['truncated set to false', { truncated: false }],
      ['truncated set to a string', { truncated: 'true' }],
      ['truncated set to 1', { truncated: 1 }],
      ['a fractional zIndex', { zIndex: 2.5 }],
    ])('ignores a payload with %s, without breaking other awareness callbacks', (_label, overrides) => {
      const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const onAwarenessChange = jest.fn();
      b.map.onAwarenessChange(onAwarenessChange);
      const payload = payloadOf(overrides);

      expect(() => a.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, payload)).not.toThrow();
      jest.advanceTimersByTime(100);

      expect(b.map.remotePendingObjects).toEqual([]);
      expect(b.map.findRemotePendingById(payloadOf().id)).toBeUndefined();
      expect(b.map.findById(payloadOf().id)).toBeUndefined();
      expect(b.core.store.currentZIndex).toBe(1);
      expect(onAwarenessChange).toHaveBeenCalled();
      expect(onAwarenessChange.mock.calls.at(-1)![0].get(a.map.localClientId)).toEqual(expect.objectContaining({ [UPMADE_LIVE_STROKE_FIELD]: expect.anything() }));
      expect(errors).not.toHaveBeenCalled();
    });

    it.each<[string, Record<string, unknown>]>([
      ['nothing changed', {}],
      ['an id of 8 characters', { id: 'abcDEF12' }],
      ['an id of 64 characters', { id: 'a1B2'.repeat(16) }],
      ['the highest zIndex', { zIndex: 2147483647 }],
      ['the lowest zIndex', { zIndex: -2147483647 }],
      ['translations of 1e9', { translateX: 1e9, translateY: -1e9 }],
      ['points of 1e9', { points: [1e9, -1e9] }],
      ['the smallest scale', { scale: 1e-6 }],
      ['the largest scale', { scale: 1e6 }],
      ['the widest stroke', { strokeWidth: 10_000 }],
      ['5000 points', { points: new Array(10_000).fill(1) }],
      ['a fill with a label and 16 keys', { fill: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i === 0 ? 'light' : i === 1 ? 'dark' : `k${i}`, '#000'])) }],
      ['truncated set', { truncated: true }],
    ])('shows a payload with %s', (_label, overrides) => {
      const payload = payloadOf(overrides);

      a.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, payload);

      const shown = remoteStroke(b, payload.id as string);
      expect(shown).toBeInstanceOf(UpmadePath);
      expect(shown).toMatchObject({ zIndex: payload.zIndex, translateX: payload.translateX, translateY: payload.translateY, scale: payload.scale, strokeWidth: payload.strokeWidth });
      expect(shown!.points).toHaveLength((payload.points as number[]).length / 2);
      expect(b.map.isRemotePendingTruncated(payload.id as string)).toBe(overrides['truncated'] === true);
    });

    it.each<[string, unknown]>([
      ['a string', 'stroke'],
      ['a number', 42],
      ['an array', [1, 2, 3, 4]],
      ['true', true],
      ['a discard marker without an id', { discarded: true }],
      ['a discard marker with a malformed id', { id: 'arrow-end-abc', discarded: true }],
    ])('ignores a payload that is %s', (_label, value) => {
      const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      expect(() => a.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, value)).not.toThrow();

      expect(b.map.remotePendingObjects).toEqual([]);
      expect(errors).not.toHaveBeenCalled();
    });

    it('shows a valid payload set directly, the smallest one too', () => {
      a.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, {
        id: 'direct01', v: 0, zIndex: 3, translateX: 0, translateY: 0, scale: 1, strokeWidth: 4, fill: { light: '#000', dark: '#fff', label: 'Black' }, opacity: 0, points: [5, 6],
      });

      expect(remoteStroke(b, 'direct01')).toMatchObject({ points: [[5, 6]], zIndex: 3, opacity: 0, fill: { light: '#000', dark: '#fff', label: 'Black' } });
    });

    it('lets go of a shown stroke when the collaborator\'s payload turns malformed', () => {
      const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      const shared = liveStrokeOf(b, a)!;

      a.map.awareness!.setLocalStateField(UPMADE_LIVE_STROKE_FIELD, { ...shared, v: shared.v + 1, points: [1] });

      expect(remoteStroke(b, path.id)).toBeDefined();
      jest.advanceTimersByTime(1000);
      expect(remoteStroke(b, path.id)).toBeUndefined();
      expect(errors).not.toHaveBeenCalled();
    });

    it('shows at most 32 collaborators\' strokes at once and ignores new ones beyond', () => {
      const clients = Array.from({ length: 40 }, () => fakeClientOf(b));
      clients.forEach((client, i) => client.share(payloadOf({ id: strokeIdOf(i), v: 0, zIndex: i + 1 })));

      expect(b.map.remotePendingObjects).toHaveLength(32);
      expect(b.map.remotePendingObjects.map(o => o.id).sort()).toEqual(clients.slice(0, 32).map((_, i) => strokeIdOf(i)).sort());
      expect(remoteStroke(b, strokeIdOf(32))).toBeUndefined();

      // Strokes that are shown keep changing.
      clients[0].share(payloadOf({ id: strokeIdOf(0), v: 1, points: [0, 0, 5, 5] }));
      expect(remoteStroke(b, strokeIdOf(0))!.points).toEqual([[0, 0], [5, 5]]);
      // Ignored ones stay ignored while there is no room.
      clients[33].share(payloadOf({ id: strokeIdOf(33), v: 1 }));
      expect(remoteStroke(b, strokeIdOf(33))).toBeUndefined();

      // A collaborator who leaves makes room for the next stroke that changes.
      clients[1].leave();
      expect(remoteStroke(b, strokeIdOf(1))).toBeUndefined();
      expect(b.map.remotePendingObjects).toHaveLength(31);
      clients[34].share(payloadOf({ id: strokeIdOf(34), v: 1 }));
      expect(remoteStroke(b, strokeIdOf(34))).toBeDefined();
      clients[35].share(payloadOf({ id: strokeIdOf(35), v: 1 }));
      expect(remoteStroke(b, strokeIdOf(35))).toBeUndefined();
      expect(b.map.remotePendingObjects).toHaveLength(32);

      // At most one more zIndex per stroke shown.
      expect(b.core.store.currentZIndex).toBeLessThanOrEqual(1 + 32);
    });

    it('raises the receiver\'s next zIndex by at most one per stroke shown, however high theirs are', () => {
      const own = startStroke(b);
      finishStroke(b, own.id);
      const next = b.core.store.currentZIndex;
      expect(next).toBe(own.zIndex + 1);

      // Ignored: nothing to stack above.
      fakeClientOf(b).share(payloadOf({ id: strokeIdOf(100), zIndex: 1e300 }));
      fakeClientOf(b).share(payloadOf({ id: strokeIdOf(101), zIndex: 2 ** 31 }));
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(b.core.store.currentZIndex).toBe(next);

      const clients = [0, 1, 2].map(() => fakeClientOf(b));
      clients[0].share(payloadOf({ id: strokeIdOf(0), zIndex: 2147483647 }));
      expect(b.core.store.currentZIndex).toBe(next + 1);
      clients[1].share(payloadOf({ id: strokeIdOf(1), zIndex: 2147483000 }));
      clients[2].share(payloadOf({ id: strokeIdOf(2), zIndex: 2147483647 }));
      expect(b.map.remotePendingObjects).toHaveLength(3);
      expect(b.core.store.currentZIndex).toBe(next + 3);

      const created = UpmadePath.create(b.core as unknown as UpmadeCore, { points: [[0, 0]] });
      expect(created.zIndex).toBe(next + 3);

      // A stroke below the receiver's objects does not raise it.
      clients.forEach(client => client.leave());
      fakeClientOf(b).share(payloadOf({ id: strokeIdOf(3), zIndex: -5 }));
      expect(b.map.remotePendingObjects).toHaveLength(1);
      expect(b.core.store.currentZIndex).toBe(next);
    });
  });

  describe('the receiver never writes a collaborator\'s stroke', () => {
    it('keeps it out of Yjs when reloading from Yjs, and keeps showing it', () => {
      const path = startStroke(a);
      growStroke(a, path, 3);
      jest.advanceTimersByTime(50);
      const shown = remoteStroke(b, path.id);
      const bUpdates = recordDocUpdates(b);

      b.map.loadFromYjs();

      expect(remoteStroke(b, path.id)).toBe(shown);
      expect(b.map.findById(path.id)).toBeUndefined();
      expect(b.map.totalCount).toBe(0);
      expect(objectsMapOf(b.map).has(path.id)).toBe(false);
      expect(bUpdates).toEqual([]);
    });

    it('forgets it when reloading finds the finished stroke in Yjs', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      // Written behind the map's back: its observer skips migration writes, which a reload picks up.
      room.drop(b.provider);
      const serialized = (a.map.findById(path.id) as UpmadePath).serialize();
      ydocOf(b.map).transact(() => objectsMapOf(b.map).set(path.id, serialized), 'migration');
      expect(remoteStroke(b, path.id)).toBeDefined();

      b.map.loadFromYjs();

      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.findById(path.id)).toBeInstanceOf(UpmadePath);
    });

    it('ignores update(), remove(), discard() and commit() for its ID', () => {
      const path = startStroke(a, [[1, 1]]);
      jest.advanceTimersByTime(50);
      const shown = remoteStroke(b, path.id)!;
      const bUpdates = recordDocUpdates(b);
      const copy = new UpmadePath({ points: [[100, 100]] });
      copy.id = path.id;

      expect(b.map.update(copy)).toBe(false);
      b.map.remove(o => o.id === path.id);
      b.map.discard(path.id);
      expect(b.map.commit(path.id)).toBe(false);

      expect(bUpdates).toEqual([]);
      expect(objectsMapOf(a.map).has(path.id)).toBe(false);
      expect(remoteStroke(b, path.id)).toBe(shown);
      expect(a.map.isPending(path.id)).toBe(true);
      expect((a.map.findById(path.id) as UpmadePath).points).toEqual([[1, 1]]);
    });

    it('does not write it when the receiver is destroyed', () => {
      const path = startStroke(a, [[1, 1]]);
      const current = growStroke(a, path, 3);
      jest.advanceTimersByTime(50);
      const bUpdates = recordDocUpdates(b);
      const aUpdates = recordDocUpdates(a);

      b.destroy();

      expect(bUpdates).toEqual([]);
      expect(aUpdates).toEqual([]);
      expect(objectsMapOf(a.map).has(path.id)).toBe(false);
      expect(a.map.isPending(path.id)).toBe(true);
      expect(a.map.findById(path.id)).toBe(current);
      expect(b.map.remotePendingObjects).toEqual([]);
    });

    it('keeps showing the stroke to the other collaborators when one of them leaves', async () => {
      const c = await createPeer(room, 'carol');
      extraPeers.push(c);
      const path = startStroke(a);
      jest.advanceTimersByTime(50);

      b.destroy();
      growStroke(a, path, 2);
      jest.advanceTimersByTime(50);

      expect(remoteStroke(c, path.id)!.points).toHaveLength(3);
    });
  });

  describe('when the collaborator goes away', () => {
    it('ends with the finished stroke only when the collaborator\'s map is destroyed mid-stroke', () => {
      const path = startStroke(a, [[0, 0]]);
      let current = growStroke(a, path, 4);
      jest.advanceTimersByTime(50);
      current = growStroke(a, current, 2);
      const aClient = a.map.localClientId!;

      a.destroy();

      expect(b.map.awareness!.getStates().has(aClient)).toBe(false);
      const committed = b.map.findById(path.id) as UpmadePath;
      expect(committed).toBeInstanceOf(UpmadePath);
      expect(committed.points).toEqual(current.points);
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(b.map.allObjects().map(o => o.id)).toEqual([path.id]);
      expect(b.core.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(2000);
      expect(b.map.findById(path.id)).toBe(committed);
      expect(b.core.engine.emitObjectsRemoved).not.toHaveBeenCalled();
    });

    it('drops the stroke at once when the collaborator leaves without finishing it', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      const aClient = a.map.localClientId!;

      removeAwarenessStates(a.map.awareness!, [aClient], 'window unload');

      expect(b.map.awareness!.getStates().has(aClient)).toBe(false);
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(objectsMapOf(b.map).has(path.id)).toBe(false);
    });

    it('drops the stroke when the awareness state of a collaborator who vanished times out', () => {
      const path = startStroke(a);
      growStroke(a, path, 2);
      jest.advanceTimersByTime(50);
      const aClient = a.map.localClientId!;
      const removals: { removed: number[]; origin: unknown }[] = [];
      b.map.awareness!.on('change', ({ removed }: { removed: number[] }, origin: unknown) => removed.length && removals.push({ removed, origin }));
      room.drop(a.provider);

      growStroke(a, path, 5);
      jest.advanceTimersByTime(29_000);
      expect(remoteStroke(b, path.id)!.points).toHaveLength(3);

      // lib0/time reads the real clock, so age the collaborator's awareness meta by hand, then let the 3 s check run.
      (b.map.awareness as unknown as { meta: Map<number, { lastUpdated: number }> }).meta.get(aClient)!.lastUpdated -= 31_000;
      jest.advanceTimersByTime(3000);

      expect(removals).toEqual([{ removed: [aClient], origin: 'timeout' }]);
      expect(b.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(b.map.remotePendingObjects).toEqual([]);
      expect(objectsMapOf(b.map).has(path.id)).toBe(false);
    });

    it('drops a stroke waiting for its finished version when the collaborator leaves', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      room.holdDocUpdates();
      finishStroke(a, path.id);
      expect(remoteStroke(b, path.id)).toBeDefined();

      removeAwarenessStates(a.map.awareness!, [a.map.localClientId!], 'window unload');

      expect(b.map.remotePendingObjects).toEqual([]);
    });
  });

  describe('the time spent building collaborators\' strokes', () => {
    /**
     * Every build of a stroke by `b` takes `cost` ms of the clock (which time passing moves on as well). `a` receives
     * the same messages through the room; its builds cost nothing and are not recorded.
     */
    const withBuildCost = (cost: number | ((payload: UpmadeLiveStroke, buildIndex: number) => number)) => {
      let spent = 0;
      const built: Array<{ id: string; v: number; points: number; at: number }> = [];
      const toPath = UpmadeLiveStrokeHelper.toPath.bind(UpmadeLiveStrokeHelper);
      jest.spyOn(performance, 'now').mockImplementation(() => Date.now() + spent);
      jest.spyOn(UpmadeLiveStrokeHelper, 'toPath').mockImplementation((core, payload, owner) => {
        if (core === (b.core as unknown as UpmadeCore)) {
          built.push({ id: payload.id, v: payload.v, points: payload.points.length / 2, at: Date.now() + spent });
          spent += typeof cost === 'number' ? cost : cost(payload, built.length - 1);
        }
        return toPath(core, payload, owner);
      });
      return { built, spent: () => spent };
    };
    const strokeOf = (n: number, v: number, points = 2) =>
      payloadOf({ id: strokeIdOf(n), v, points: Array.from({ length: points * 2 }, (_, i) => i + v) });

    afterEach(() => jest.restoreAllMocks());

    it('builds a stroke at once while the budget lasts', () => {
      const { built } = withBuildCost(30);
      const client = fakeClientOf(b);

      client.share(strokeOf(1, 1));
      client.share(strokeOf(1, 2));
      client.share(strokeOf(1, 3));

      expect(built.map(entry => entry.v)).toEqual([1, 2, 3]);
      expect(remoteStroke(b, strokeIdOf(1))!.points[0]).toEqual([3, 4]);
    });

    it('builds a stroke from its latest state once the budget allows it again, skipping the states in between', () => {
      const { built } = withBuildCost(60);
      const client = fakeClientOf(b);
      const onObjectsChange = jest.fn();
      b.map.onObjectsChange(onObjectsChange);

      client.share(strokeOf(1, 1));
      client.share(strokeOf(1, 2));
      // 100 ms of budget, 120 spent: the next states wait.
      client.share(strokeOf(1, 3));
      client.share(strokeOf(1, 4));
      expect(built.map(entry => entry.v)).toEqual([1, 2]);
      expect(remoteStroke(b, strokeIdOf(1))!.points[0]).toEqual([2, 3]);
      onObjectsChange.mockClear();

      // 100 ms, plus a tenth of the 120 ms the builds took, minus 120 ms: 8 ms over, positive again after 80 ms.
      jest.advanceTimersByTime(80);
      expect(built).toHaveLength(2);
      jest.advanceTimersByTime(1);

      expect(built.map(entry => entry.v)).toEqual([1, 2, 4]);
      expect(remoteStroke(b, strokeIdOf(1))!.points[0]).toEqual([4, 5]);
      expect(onObjectsChange).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(5000);
      expect(built).toHaveLength(3);
    });

    it('drops a stroke given up while its build waits, at once and without building it', () => {
      const { built } = withBuildCost(150);
      const client = fakeClientOf(b);
      client.share(strokeOf(1, 1));
      client.share(strokeOf(1, 2));
      expect(built).toHaveLength(1);

      client.share({ id: strokeIdOf(1), discarded: true });

      expect(remoteStroke(b, strokeIdOf(1))).toBeUndefined();
      jest.advanceTimersByTime(5000);
      expect(built).toHaveLength(1);
      expect(b.map.remotePendingObjects).toEqual([]);
    });

    it('lets go of a stroke finished while its build waits, and builds nothing for it', () => {
      const { built } = withBuildCost(150);
      const client = fakeClientOf(b);
      client.share(strokeOf(1, 1));
      client.share(strokeOf(1, 2));

      client.share(null);
      jest.advanceTimersByTime(999);
      expect(remoteStroke(b, strokeIdOf(1))!.points[0]).toEqual([1, 2]);
      jest.advanceTimersByTime(5000);

      expect(built).toHaveLength(1);
      expect(b.map.remotePendingObjects).toEqual([]);
    });

    it('builds nothing for a collaborator who left while their build waited', () => {
      const { built } = withBuildCost(150);
      const client = fakeClientOf(b);
      client.share(strokeOf(1, 1));
      client.share(strokeOf(1, 2));

      client.leave();
      jest.advanceTimersByTime(5000);

      expect(built).toHaveLength(1);
      expect(b.map.remotePendingObjects).toEqual([]);
    });

    it('builds the strokes that wait in turn, so a collaborator who sends often does not take the whole budget', () => {
      const { built } = withBuildCost(57);
      const label = () => built.map(entry => `${entry.id}@${entry.v}`);
      const busy = fakeClientOf(b);
      const other = fakeClientOf(b);
      busy.share(strokeOf(1, 1));
      busy.share(strokeOf(1, 2));
      // 2.6 ms over budget: the other one waits for the next turn, 50 ms later.
      other.share(strokeOf(2, 1));
      expect(label()).toEqual([`${strokeIdOf(1)}@1`, `${strokeIdOf(1)}@2`]);

      // The budget is back before that turn; the busy one's next state still waits behind the other one.
      jest.advanceTimersByTime(30);
      busy.share(strokeOf(1, 3));
      expect(built).toHaveLength(2);
      jest.advanceTimersByTime(20);
      expect(label()).toEqual([`${strokeIdOf(1)}@1`, `${strokeIdOf(1)}@2`, `${strokeIdOf(2)}@1`]);

      // The busy one gets its turn after that, with its latest state.
      for (let v = 4; v < 100; v++) {
        busy.share(strokeOf(1, v));
        jest.advanceTimersByTime(10);
      }
      expect(built.filter(entry => entry.id === strokeIdOf(1)).length).toBeGreaterThan(2);
      expect(remoteStroke(b, strokeIdOf(2))).toBeDefined();
    });

    it('keeps the place in line of a collaborator who sends again while waiting', () => {
      const { built } = withBuildCost(60);
      const label = () => built.map(entry => `${entry.id}@${entry.v}`);
      const heavy = fakeClientOf(b);
      const quick = fakeClientOf(b);
      heavy.share(strokeOf(1, 1));
      heavy.share(strokeOf(1, 2));
      // Over budget: the quick one waits first, then the heavy one.
      quick.share(strokeOf(2, 1));
      heavy.share(strokeOf(1, 3));
      jest.advanceTimersByTime(20);
      quick.share(strokeOf(2, 2));
      jest.advanceTimersByTime(20);
      quick.share(strokeOf(2, 3));

      jest.advanceTimersByTime(60);

      expect(label().slice(0, 3)).toEqual([`${strokeIdOf(1)}@1`, `${strokeIdOf(1)}@2`, `${strokeIdOf(2)}@3`]);
    });

    it('builds a collaborator who sends often in turn with those who send seldom', () => {
      const { built } = withBuildCost(60);
      const heavy = fakeClientOf(b);
      const quick = fakeClientOf(b);
      heavy.share(strokeOf(1, 1));
      heavy.share(strokeOf(1, 2));

      // The quick one shares every 50 ms (a short stroke), the heavy one every 250 ms (a long one), for 10 s.
      for (let t = 10, v = 3; t <= 10_000; t += 10, v++) {
        if (t % 50 === 0) {
          quick.share(strokeOf(2, v));
        }
        if (t % 250 === 120) {
          heavy.share(strokeOf(1, v));
        }
        jest.advanceTimersByTime(10);
      }

      const quickBuilds = built.filter(entry => entry.id === strokeIdOf(2));
      const heavyBuilds = built.filter(entry => entry.id === strokeIdOf(1)).slice(2);
      expect(quickBuilds.length).toBeGreaterThanOrEqual(heavyBuilds.length - 1);
      expect(heavyBuilds.length).toBeGreaterThanOrEqual(quickBuilds.length - 1);
      // No long gaps: about one build per 600 ms is shared by the two.
      const gaps = quickBuilds.slice(1).map((entry, i) => entry.at - quickBuilds[i].at);
      expect(Math.max(...gaps)).toBeLessThan(2000);
    });

    it('does not let another client take the ID of a stroke that waits to be built', () => {
      const { built } = withBuildCost(150);
      const busy = fakeClientOf(b);
      const drawer = fakeClientOf(b);
      const copier = fakeClientOf(b);
      busy.share(strokeOf(9, 1));
      // Over budget: a stroke of the copier waits, then the drawer's new stroke.
      copier.share(strokeOf(5, 1));
      drawer.share(strokeOf(1, 1));
      // The copier, first in line, shares the drawer's ID with points of its own, and keeps doing so.
      copier.share(payloadOf({ id: strokeIdOf(1), v: 50, points: [1050, 1051, 1052, 1053] }));
      jest.advanceTimersByTime(50);
      drawer.share(strokeOf(1, 2));

      jest.advanceTimersByTime(5000);
      copier.share(payloadOf({ id: strokeIdOf(1), v: 51, points: [2050, 2051] }));
      jest.advanceTimersByTime(5000);

      expect(built.filter(entry => entry.id === strokeIdOf(1)).map(entry => entry.v)).toEqual([2]);
      expect(remoteStroke(b, strokeIdOf(1))!.points[0]).toEqual([2, 3]);
      // What the copier waited with before is superseded by what it shares now.
      expect(built.some(entry => entry.id === strokeIdOf(5))).toBe(false);
    });

    it('builds again within seconds after the page paused during a build', () => {
      // The first build is interrupted for 10 minutes (a debugger, a frozen or sleeping device); later ones take 5 ms.
      const { built } = withBuildCost((_payload, index) => (index === 0 ? 600_000 : 5));
      const client = fakeClientOf(b);
      client.share(strokeOf(1, 1));
      const paused = built[0].at + 600_000;

      for (let v = 2; v <= 20; v++) {
        jest.advanceTimersByTime(1000);
        client.share(strokeOf(1, v));
      }

      expect(built.length).toBeGreaterThan(1);
      expect(built[1].at - paused).toBeLessThanOrEqual(6000);
      expect(remoteStroke(b, strokeIdOf(1))!.points[0]).toEqual([20, 21]);
    });

    it('spends about a tenth of the time building, however many clients send however often', () => {
      const { spent } = withBuildCost(60);
      const clients = Array.from({ length: 32 }, () => fakeClientOf(b));
      const start = Date.now();

      for (let v = 1; v <= 40; v++) {
        clients.forEach((client, n) => client.share(strokeOf(n, v, 500)));
        jest.advanceTimersByTime(10);
      }
      // 32 builds of 60 ms at 100 ms per second.
      jest.advanceTimersByTime(30_000);

      const elapsed = Date.now() - start + spent();
      // The budget, what is refilled over the time passed, and one build started with the last of it.
      expect(spent()).toBeLessThanOrEqual(100 + elapsed / 10 + 60);
      // All of them are shown, in their latest state, in the end.
      expect(b.map.remotePendingObjects).toHaveLength(32);
      b.map.remotePendingObjects.forEach(object => expect((object as unknown as UpmadePath).points[0]).toEqual([40, 41]));
    });

    it('keeps to the cap of 32 strokes, counting those waiting to be built', () => {
      withBuildCost(150);
      const clients = Array.from({ length: 41 }, () => fakeClientOf(b));
      // The first one is built and uses up the budget; the others wait, as far as the cap allows.
      clients.forEach((client, n) => client.share(strokeOf(n, 1)));
      expect(b.map.remotePendingObjects).toHaveLength(1);
      expect((b.map as unknown as { _remotePendingDeferredClients: Map<number, string> })._remotePendingDeferredClients.size).toBe(31);

      jest.advanceTimersByTime(120_000);

      expect(b.map.remotePendingObjects).toHaveLength(32);
      expect(b.map.remotePendingObjects.map(object => object.id).sort()).toEqual(Array.from({ length: 32 }, (_, n) => strokeIdOf(n)).sort());
    });

    it('builds the other waiting strokes and shows them when one fails to build', () => {
      const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      withBuildCost(payload => {
        if (payload.id === strokeIdOf(2)) {
          throw new Error('boom');
        }
        return 150;
      });
      const onObjectsChange = jest.fn();
      b.map.onObjectsChange(onObjectsChange);
      fakeClientOf(b).share(strokeOf(9, 1));
      [1, 2, 3].forEach(n => fakeClientOf(b).share(strokeOf(n, 1)));
      onObjectsChange.mockClear();

      jest.advanceTimersByTime(10_000);

      expect(b.map.remotePendingObjects.map(object => object.id).sort()).toEqual([strokeIdOf(1), strokeIdOf(3), strokeIdOf(9)]);
      expect(onObjectsChange).toHaveBeenCalled();
      expect(errors).toHaveBeenCalledWith(expect.stringContaining('Building a collaborator'), expect.any(Error));
      expect((b.map as unknown as { _remotePendingDeferredClients: Map<number, string> })._remotePendingDeferredClients.size).toBe(0);
    });

    it('builds nothing after the receiver is destroyed', () => {
      const { built } = withBuildCost(150);
      const client = fakeClientOf(b);
      client.share(strokeOf(1, 1));
      client.share(strokeOf(1, 2));

      b.destroy();
      jest.advanceTimersByTime(5000);

      expect(built).toHaveLength(1);
    });
  });

  describe('a collaborator who joins mid-stroke', () => {
    it('sees the stroke as soon as its map is initialized, then the finished one', async () => {
      const path = startStroke(a, [[0, 0]]);
      const current = growStroke(a, path, 4);
      jest.advanceTimersByTime(50);

      const { core, map } = createMap('carol');
      await map.initialize(core as unknown as UpmadeCore, 'ws', { providers: [room.factory] });
      const c = toPeer(room, core, map);
      extraPeers.push(c);

      expect(remoteStroke(c, path.id)).toMatchObject({ points: current.points, zIndex: path.zIndex, userId: 'alice', isCompleted: false });
      expect(geometryOf(remoteStroke(c, path.id)!)).toEqual(geometryOf(current));
      expect(c.map.findById(path.id)).toBeUndefined();
      expect(objectsMapOf(c.map).has(path.id)).toBe(false);

      finishStroke(a, path.id);

      expect(c.map.findById(path.id)).toBeInstanceOf(UpmadePath);
      expect(c.map.findRemotePendingById(path.id)).toBeUndefined();
      expect(c.core.engine.emitObjectsAdded).toHaveBeenCalledTimes(1);
    });

    it('does not see a stroke that was finished before it joined as one being drawn', async () => {
      const path = startStroke(a);
      finishStroke(a, path.id);

      const c = await createPeer(room, 'carol');
      extraPeers.push(c);

      expect(c.map.findById(path.id)).toBeInstanceOf(UpmadePath);
      expect(c.map.remotePendingObjects).toEqual([]);
    });

    it('does not see a stroke that was given up before it joined', async () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      a.map.discard(path.id);

      const c = await createPeer(room, 'carol');
      extraPeers.push(c);

      expect(c.map.awareness!.getStates().get(a.map.localClientId!)![UPMADE_LIVE_STROKE_FIELD]).toEqual({ id: path.id, discarded: true });
      expect(c.map.remotePendingObjects).toEqual([]);
      expect(c.map.findById(path.id)).toBeUndefined();
    });
  });

  describe('stacking new objects above collaborators\' strokes', () => {
    it('gives the receiver\'s next object a zIndex above the strokes collaborators are drawing', () => {
      const first = startStroke(b);
      finishStroke(b, first.id);
      expect(b.core.store.currentZIndex).toBe(first.zIndex + 1);

      const path = startStroke(a);
      expect(path.zIndex).toBe(first.zIndex + 1);
      jest.advanceTimersByTime(50);

      expect(b.core.store.currentZIndex).toBe(path.zIndex + 1);
      expect(UpmadeZOrderHelper.nextZIndex(b.map.allObjects())).toBe(path.zIndex);

      const own = startStroke(b);
      expect(own.zIndex).toBe(path.zIndex + 1);
      expect(b.core.store.withRemotePendingObjects(b.map.allObjects().sort(UpmadeZOrderHelper.compareStackOrder)).map(o => o.id)).toEqual([
        first.id,
        path.id,
        own.id,
      ]);

      finishStroke(a, path.id);
      finishStroke(b, own.id);
      expect(a.map.allObjects().sort(UpmadeZOrderHelper.compareStackOrder).map(o => o.id)).toEqual([first.id, path.id, own.id]);
      expect(b.map.allObjects().sort(UpmadeZOrderHelper.compareStackOrder).map(o => o.id)).toEqual([first.id, path.id, own.id]);
    });

    it('steps past the zIndex of a stroke a collaborator is drawing, so a new object does not tie with it', () => {
      const own = startStroke(b);
      finishStroke(b, own.id);
      const next = b.core.store.currentZIndex;
      expect(next).toBe(own.zIndex + 1);

      // One stroke far above, one right at the top of the window the receiver stacks new objects in.
      fakeClientOf(b).share(payloadOf({ id: strokeIdOf(0), zIndex: next + 1000 }));
      fakeClientOf(b).share(payloadOf({ id: strokeIdOf(1), zIndex: next + 2 }));
      expect(b.map.remotePendingObjects).toHaveLength(2);

      expect(b.core.store.currentZIndex).toBe(next + 3);
      const created = UpmadePath.create(b.core as unknown as UpmadeCore, { points: [[0, 0]] });
      expect(b.map.remotePendingObjects.map(o => o.zIndex)).not.toContain(created.zIndex);
    });

    it('stops counting a stroke for new zIndexes once it is dropped', () => {
      const path = startStroke(a);
      jest.advanceTimersByTime(50);
      expect(b.core.store.currentZIndex).toBe(path.zIndex + 1);

      a.map.discard(path.id);

      expect(b.core.store.currentZIndex).toBe(1);
      expect(b.core.store.withRemotePendingObjects([])).toEqual([]);
    });
  });
});
