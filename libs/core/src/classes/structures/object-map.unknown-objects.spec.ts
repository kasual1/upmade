import * as Y from 'yjs';
import { UpmadeObjectMap } from './object-map.structure';
import { UpmadeCore } from '../core/core.class';
import { UpmadeReviver } from '../core/reviver.class';
import { UpmadeBaseObject } from '../objects/base-object.class';
import { UpmadeGroup } from '../objects/group.class';
import { UpmadePath } from '../objects/path.class';
import { UpmadeSelectionGroup } from '../objects/selection-group.class';
import { UpmadeUnknownObject } from '../objects/unknown-object.class';
import { buildCanvasSnapshot } from '../agent/agent-snapshot';
import { copyObjectsExecutor } from '../executors/copy-objects.executor';
import { resizeObjectExecutor } from '../executors/resize-object.executor';
import { rotateObjectExecutor } from '../executors/rotate-object.executor';
import { setStyleExecutor } from '../executors/set-style.executor';

// Real Yjs, the real core and the real reviver on purpose: these tests pin that an object of a later version survives
// this version, in the document and for the other people working in it.

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

/** Same-realm deep clone: Yjs rejects objects from Jest's structuredClone realm, which `serialize()` uses. */
const sameRealmClone = (value: any): any => {
  if (Array.isArray(value)) return value.map(sameRealmClone);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined).map(([key, entry]) => [key, sameRealmClone(entry)]));
  }
  return value;
};

const FUTURE = {
  __class__: 'UpmadeFutureObject',
  id: 'future',
  translateX: 10,
  translateY: 20,
  width: 300,
  height: 200,
  scale: 1,
  zIndex: 3,
  series: [{ values: [1, 2] }],
};

describe('unknown objects in a shared document (real Yjs)', () => {
  let originalStructuredClone: typeof structuredClone;
  const maps: UpmadeObjectMap<any>[] = [];

  beforeAll(() => {
    originalStructuredClone = globalThis.structuredClone;
    (globalThis as any).structuredClone = sameRealmClone;
  });

  afterAll(() => {
    (globalThis as any).structuredClone = originalStructuredClone;
  });

  afterEach(() => {
    maps.splice(0).forEach(map => map.destroy());
    jest.restoreAllMocks();
  });

  const ydocOf = (map: UpmadeObjectMap<any>): Y.Doc => (map as unknown as { _ydoc: Y.Doc })._ydoc;
  const storedIn = (map: UpmadeObjectMap<any>, id: string) => ydocOf(map).getMap('objects').get(id);
  const store = (map: UpmadeObjectMap<any>, id: string, value: unknown) => ydocOf(map).getMap('objects').set(id, value);

  const createPeer = async (userId: string) => {
    const engine = new Proxy({ forceUpdate: 0, viewport: {} } as Record<string, unknown>, {
      get: (target, key: string) => (key in target ? target[key] : jest.fn()),
    });
    const core = new UpmadeCore(engine as any);
    core.setUser({ id: userId, displayName: userId } as any);
    core.store.state.activeWorkspace = { id: 'ws' } as any;
    const map = new UpmadeObjectMap<any>();
    core.store.state.objects = map;
    await map.initialize(core, 'ws', { providers: [] });
    maps.push(map);
    return { core, map };
  };

  /** Two people on one board: each change to one document reaches the other. */
  const createBoard = async () => {
    const [mine, theirs] = [await createPeer('me'), await createPeer('colleague')];
    const link = (from: Y.Doc, to: Y.Doc) => from.on('update', (update: Uint8Array, origin: unknown) => origin !== to && Y.applyUpdate(to, update, from));
    const [myDoc, theirDoc] = [ydocOf(mine.map), ydocOf(theirs.map)];
    Y.applyUpdate(myDoc, Y.encodeStateAsUpdate(theirDoc), theirDoc);
    Y.applyUpdate(theirDoc, Y.encodeStateAsUpdate(myDoc), myDoc);
    link(myDoc, theirDoc);
    link(theirDoc, myDoc);
    return { mine, theirs };
  };

  const addPath = (core: UpmadeCore, id: string) => {
    const path = UpmadePath.create(core, { points: [[0, 0], [50, 50]], translateX: 0, translateY: 0, scale: 1, fill: { light: '#000', dark: '#fff' }, strokeWidth: 4 });
    path.id = id;
    core.addObject(path);
    return path;
  };

  const addGroup = (core: UpmadeCore, id: string, childIds: string[]) => {
    const group = UpmadeGroup.create(core);
    group.id = id;
    group.childIds = childIds;
    group.finalize();
    core.addObject(group);
    return group;
  };

  const select = (core: UpmadeCore, ids: string[]) => core.selectObjects(ids.map(id => core.store.objects.findById(id) as UpmadeBaseObject<any>));
  const loadAgain = (map: UpmadeObjectMap<any>) => (map as any).loadFromYjs();
  const idsIn = (map: UpmadeObjectMap<any>) => map.filter(object => !(object instanceof UpmadeSelectionGroup)).map(object => object.id).sort();

  it('loads a board with an unknown object and two known ones', async () => {
    const { map, core } = await createPeer('me');
    addPath(core, 'path-1');
    addPath(core, 'path-2');
    store(map, 'future', FUTURE);

    loadAgain(map);

    expect(idsIn(map)).toEqual(['future', 'path-1', 'path-2']);
    expect(map.findById('path-1')).toBeInstanceOf(UpmadePath);
    expect(map.findById('future')).toBeInstanceOf(UpmadeUnknownObject);
    expect(map.findById('future').boundingBox).toEqual(expect.objectContaining({ x: 10, y: 20, width: 300, height: 200 }));
    expect(storedIn(map, 'future')).toEqual(FUTURE);
  });

  it('shows an unknown object that arrives from a colleague', async () => {
    const { mine, theirs } = await createBoard();
    addPath(mine.core, 'path-1');
    addPath(theirs.core, 'path-2');

    store(theirs.map, 'future', FUTURE);

    expect(idsIn(mine.map)).toEqual(['future', 'path-1', 'path-2']);
    expect(mine.map.findById('future')).toBeInstanceOf(UpmadeUnknownObject);

    store(theirs.map, 'future', { ...FUTURE, translateX: 99 });
    expect(mine.map.findById('future').translateX).toBe(99);
  });

  it('changes only the position in the document when the object is moved, and undo restores it', async () => {
    const { mine, theirs } = await createBoard();
    store(theirs.map, 'future', FUTURE);
    mine.map.stopUndoCapturing();

    mine.map.findById('future').move(40, 30, 0, 0);

    const moved = { ...FUTURE, translateX: 50, translateY: 50 };
    expect(storedIn(mine.map, 'future')).toEqual(moved);
    expect(storedIn(theirs.map, 'future')).toEqual(moved);

    mine.map.undo();
    expect(storedIn(theirs.map, 'future')).toEqual(FUTURE);
    expect(mine.map.findById('future').translateX).toBe(10);
  });

  it('loads the rest of the board when stored values can not be read', async () => {
    const { mine, theirs } = await createBoard();
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const revive = UpmadeReviver.prototype.revive;
    jest.spyOn(UpmadeReviver.prototype, 'revive').mockImplementation(function (this: UpmadeReviver, value: any) {
      if (value.id === 'broken') throw new Error('broken');
      return revive.call(this, value) as any;
    });
    addPath(theirs.core, 'path-1');
    const values: Record<string, unknown> = {
      'broken': { __class__: 'UpmadeShape', id: 'broken' },
      'empty': {},
      'no-class': { id: 'other-id', width: 'wide' },
      'number': 5,
      'text': 'text',
      'list': [1, 2],
      'null': null,
    };

    Object.entries(values).forEach(([id, value]) => store(theirs.map, id, value));
    const live = idsIn(mine.map);
    loadAgain(mine.map);

    expect(live).toEqual(['broken', 'empty', 'no-class', 'path-1']);
    expect(idsIn(mine.map)).toEqual(live);
    expect(mine.map.findById('no-class')).toBeInstanceOf(UpmadeUnknownObject);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('"broken"'), expect.any(Error));
    Object.entries(values).forEach(([id, value]) => expect(storedIn(mine.map, id)).toEqual(value));
  });

  describe('copy, cut and delete', () => {
    const payloadOf = (core: UpmadeCore) => core.clipboardManager.sessionClipboardPayload?.objects.map(object => object.id);
    let core: UpmadeCore;
    let map: UpmadeObjectMap<any>;

    beforeEach(async () => {
      ({ core, map } = await createPeer('me'));
      store(map, 'future', FUTURE);
      loadAgain(map);
      addPath(core, 'path-1');
      addPath(core, 'path-2');
    });

    it('leaves an unknown object in place when it is cut, and the clipboard as it was', () => {
      select(core, ['path-1']);
      core.clipboardManager.copy();
      select(core, ['future']);

      core.clipboardManager.cut();

      expect(storedIn(map, 'future')).toEqual(FUTURE);
      expect(payloadOf(core)).toEqual(['path-1']);
    });

    it('cuts the other selected objects', () => {
      select(core, ['future', 'path-1']);

      core.clipboardManager.cut();

      expect(idsIn(map)).toEqual(['future', 'path-2']);
      expect(payloadOf(core)).toEqual(['path-1']);
      expect(map.findById('future').isSelected).toBe(false);
      expect(core.store.selectionGroup).toBeNull();
    });

    it('keeps the groups around an unknown object when they are cut', () => {
      addGroup(core, 'inner', ['future', 'path-1']);
      addGroup(core, 'outer', ['inner', 'path-2']);
      select(core, ['outer']);

      core.clipboardManager.cut();

      expect(idsIn(map)).toEqual(['future', 'inner', 'outer']);
      expect(map.findById('outer').childIds).toEqual(['inner']);
      expect(map.findById('inner').childIds).toEqual(['future']);
      expect(map.findById('outer').boundingBox).toEqual(expect.objectContaining({ x: 10, y: 20, width: 300, height: 200 }));
      expect(storedIn(map, 'future')).toEqual(FUTURE);
    });

    it('leaves it out of copies of a group, and copies no group of nothing else', () => {
      addGroup(core, 'mixed', ['future', 'path-1']);
      const mixed = core.clipboardManager.createCopies([map.findById('mixed')]);
      expect(mixed).toHaveLength(1);
      expect((mixed[0] as UpmadeGroup)._pendingChildren).toEqual([expect.any(UpmadePath)]);
      expect((map.findById('mixed') as UpmadeGroup).copy()._pendingChildren).toEqual([expect.any(UpmadePath)]);

      map.findById('mixed').childIds = ['future'];
      expect(core.clipboardManager.createCopies([map.findById('mixed'), map.findById('future')])).toEqual([]);
    });

    it('deletes it like any other object', () => {
      select(core, ['future', 'path-1']);

      core.delete();

      expect(idsIn(map)).toEqual(['path-2']);
      expect(storedIn(map, 'future')).toBeUndefined();
    });
  });

  describe('agents', () => {
    let core: UpmadeCore;
    let map: UpmadeObjectMap<any>;
    const prepare = (executor: { prepare: (run: any, action: any) => unknown }, action: Record<string, unknown>) => executor.prepare({ core, map }, action);

    beforeEach(async () => {
      ({ core, map } = await createPeer('me'));
      store(map, 'future', FUTURE);
      loadAgain(map);
      addPath(core, 'path-1');
      addPath(core, 'path-2');
      addGroup(core, 'group', ['future', 'path-1']);
    });

    it('see it as unknown, with its place', () => {
      const objects = buildCanvasSnapshot(core, 'agent').objects;

      expect(objects.find(object => object.id === 'future')).toEqual(expect.objectContaining({ type: 'unknown', x: 10, y: 20, width: 300, height: 200 }));
    });

    it('can not resize or rotate it, also not as part of a group', () => {
      const refusal = { reason: 'not-allowed', objectIds: ['future'] };

      expect(prepare(resizeObjectExecutor, { objectId: 'group', width: 10 })).toEqual(refusal);
      expect(prepare(rotateObjectExecutor, { objectId: 'group', angle: 10 })).toEqual(refusal);
      expect(prepare(resizeObjectExecutor, { objectId: 'path-2', width: 10 })).toEqual(expect.objectContaining({ targetIds: ['path-2'] }));
      core.ungroup([map.findById('group')]);
      expect(prepare(resizeObjectExecutor, { objectId: 'future', width: 10 })).toEqual(refusal);
      expect(prepare(rotateObjectExecutor, { objectId: 'future', angle: 10 })).toEqual(refusal);
    });

    it('can neither copy nor style it, but what is with it', () => {
      const allowed = expect.objectContaining({ targetIds: ['group'] });
      expect(prepare(copyObjectsExecutor, { objectIds: ['group'] })).toEqual(allowed);
      expect(prepare(setStyleExecutor, { objectIds: ['group'], style: { opacity: 0.5 } })).toEqual(allowed);

      map.findById('group').childIds = ['future'];
      expect(prepare(copyObjectsExecutor, { objectIds: ['group'] })).toEqual({ reason: 'not-allowed', objectIds: ['future'] });
      expect(prepare(setStyleExecutor, { objectIds: ['group'], style: { opacity: 0.5 } })).toEqual({ reason: 'invalid-target', objectIds: ['group'] });
    });
  });
});
