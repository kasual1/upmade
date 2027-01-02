import { createDefinition, syncAll, useSameRealmClone, WidgetPeer } from '../../__fixtures__/widget-board';
import { UpmadeGroup } from '../objects/group.class';
import type { UpmadeWidgetObject } from '../objects/widget-object.class';
import { UpmadeReviver } from './reviver.class';
import { UpmadeWorkspace } from './workspace.class';

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

describe('UpmadeCore: widgets (real Yjs)', () => {
  let restoreClone: () => void;
  let peer: WidgetPeer;

  const revive = (saved: Record<string, unknown>) => new UpmadeReviver(peer.core).revive<UpmadeWidgetObject>(saved);
  const thrownBy = (run: () => unknown): any => {
    try {
      run();
    } catch (error) {
      return error;
    }
    return undefined;
  };

  beforeAll(() => (restoreClone = useSameRealmClone()));
  afterAll(() => restoreClone());

  beforeEach(async () => {
    peer = await WidgetPeer.create();
    peer.add({ id: 'w', data: { items: { a: { text: 'Milk' } } } });
    peer.map.clearHistory();
    peer.calls.length = 0;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    peer.close();
  });

  describe('updateObject', () => {
    it('merges "data" into the widget, with other properties as one undo step', () => {
      const widget = peer.widget('w')!;
      peer.core.updateObject(widget, { translateX: 50, data: { title: 'New' } });
      expect(widget).toMatchObject({ translateX: 50, data: { title: 'New', items: { a: { text: 'Milk' } } } });
      expect(peer.map.undoState.undoStackSize).toBe(1);
      peer.map.undo();
      expect(peer.widget('w')).toMatchObject({ translateX: 0, data: { title: 'To do' } });
    });

    it('throws and changes nothing if the data does not fit', () => {
      const widget = peer.widget('w')!;
      const error = thrownBy(() => peer.core.updateObject(widget, { translateX: 50, data: { title: 5 } }));
      expect(error).toMatchObject({ code: 'invalid', path: expect.stringContaining('title') });
      expect(widget).toMatchObject({ translateX: 0, data: { title: 'To do' } });
      expect(peer.map.canUndo()).toBe(false);
    });
  });

  describe('updateWorkspace', () => {
    /** The board's objects as an app gets them from an export or its own server. */
    const exported = (change: (widget: Record<string, any>) => void): UpmadeWorkspace => {
      const saved = JSON.parse(JSON.stringify(peer.widget('w')!.serialize()));
      change(saved);
      const workspace = new UpmadeWorkspace({ id: 'ws', name: 'Board' });
      workspace.objects = [revive(saved)];
      return workspace;
    };

    it('writes only the differences of a widget and keeps its object', async () => {
      const other = await WidgetPeer.create('other');
      syncAll(peer, other);
      const widget = peer.widget('w');
      const workspace = exported(saved => {
        saved.translateX = 50;
        saved.data.title = 'From the app';
      });
      other.map.updateWidgetData('w', [{ items: { a: { done: true } } }]);

      const diff = await peer.core.updateWorkspace(workspace);
      expect(diff!.updated).toEqual([widget]);
      expect(peer.widget('w')).toBe(widget);
      syncAll(peer, other);
      for (const { translateX, data } of [peer.widget('w')!, other.widget('w')!]) {
        expect({ translateX, data }).toEqual({ translateX: 50, data: { title: 'From the app', items: { a: { text: 'Milk', done: true } } } });
      }
      other.close();
    });

    it.each([
      ['another widget', (saved: any) => (saved.widgetId = 'acme.chart')],
      ['data of another version', (saved: any) => (saved.dataVersion = 2)],
    ])('replaces the object with %s', async (_name, change) => {
      const widget = peer.widget('w');
      const workspace = exported(change);
      await peer.core.updateWorkspace(workspace);
      expect(peer.widget('w')).not.toBe(widget);
      expect(peer.widget('w')!.data).toEqual(widget!.data);
      expect(Object.keys(peer.stored.widgetData)).toEqual(['w']);
    });
  });

  describe('copies', () => {
    const copyAndPaste = (ids: string[]) => {
      const copies = peer.core.clipboardManager.createCopies(ids.map(id => peer.map.findById(id)));
      return peer.core.clipboardManager.insertCopies(copies, 10, 10);
    };

    it('have data of their own', () => {
      const [copy] = copyAndPaste(['w']) as UpmadeWidgetObject[];
      peer.map.updateWidgetData(copy.id, [{ title: 'Copy' }]);
      expect(peer.widget(copy.id)!.data).toEqual({ title: 'Copy', items: { a: { text: 'Milk' } } });
      expect(peer.widget('w')!.data.title).toBe('To do');
    });

    it('keep the data of widgets in groups', () => {
      const group = UpmadeGroup.createFromObjects(peer.core, [peer.widget('w')!]);
      peer.core.addObject(group);
      const copies = copyAndPaste([group.id]);
      const copy = copies.find(object => 'widgetId' in object) as UpmadeWidgetObject;
      expect(copy.id).not.toBe('w');
      expect(peer.stored.widgetData[copy.id]).toEqual(peer.stored.widgetData.w);
    });

    it('leave out widgets of the clipboard that are broken', () => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const saved = peer.widget('w')!.serialize();
      const { data: _data, ...withoutData } = saved;
      const paste = (object: unknown) => (peer.core.clipboardManager as any).reviveCopies([object]);
      expect(paste(saved)).toHaveLength(1);
      expect(paste(withoutData)).toEqual([]);
      expect(paste({ ...saved, data: [] })).toEqual([]);
      expect(error).toHaveBeenCalledTimes(1);
    });
  });

  describe('agentic actions', () => {
    let now: number;

    const settle = async <T>(promise: Promise<T>): Promise<T> => {
      let isDone = false;
      promise.then(
        () => (isDone = true),
        () => (isDone = true),
      );
      for (let frame = 0; frame < 400 && !isDone; frame++) {
        await tick();
      }
      return promise;
    };
    const tick = async () => {
      now += 16;
      peer.core.agenticCursorManager.tick(now);
      for (let i = 0; i < 20; i++) {
        await Promise.resolve();
      }
    };

    beforeEach(() => {
      now = 1000;
      jest.spyOn(performance, 'now').mockImplementation(() => now);
      Object.assign(peer.core.store.state, { scale: 1, translateX: 0, translateY: 0, viewportWidth: 800, viewportHeight: 600, debugInfo: {} });
      peer.core.agenticCursorManager.add({ id: 'agent', position: { x: 0, y: 0 }, appearance: { name: 'Agent', color: '#7C3AED', status: null, visible: true } });
    });

    it('copy a widget with its data', async () => {
      const result = await settle(peer.core.agenticActionManager.perform('agent', { type: 'copyObjects', objectIds: ['w'] }, { instant: true }));
      expect(result.completed).toBe(true);
      const copyId = Object.keys(peer.stored.widgetData).find(id => id !== 'w')!;
      expect(peer.widget(copyId)!.data).toEqual(peer.widget('w')!.data);
    });

    it('go on when a person changes the data of the widget they move', async () => {
      const moving = peer.core.agenticActionManager.perform('agent', { type: 'moveObject', objectId: 'w', to: { x: 500, y: 500 } } as any);
      for (let frame = 0; frame < 3; frame++) {
        await tick();
      }
      expect(peer.map.updateWidgetData('w', [{ title: 'Mine' }]).error).toBeUndefined();
      await expect(settle(moving)).resolves.toMatchObject({ completed: true });
      expect(peer.widget('w')!.data.title).toBe('Mine');
      expect(peer.widget('w')!.translateX).toBeGreaterThan(100);
    });

    it('report changed data once, when they end', async () => {
      let finish!: (fill: unknown) => void;
      const placeholder = revive({ ...peer.widget('w')!.serialize(), id: 'new' });
      const fill = new Promise(resolve => (finish = resolve));
      const adding = peer.core.agenticActionManager.perform('agent', { type: 'addObject', object: placeholder, fill } as any, { instant: true });
      for (let frame = 0; frame < 20; frame++) {
        await tick();
      }
      peer.map.withOrigin(peer.map.getAgentOrigin('agent')!, () => peer.map.updateWidgetData('w', [{ title: 'Agent' }]));
      expect(peer.callsOf('emitObjectsUpdated')).toEqual([]);
      finish({ content: placeholder, apply: () => undefined });
      await expect(settle(adding)).resolves.toMatchObject({ completed: true });
      expect(peer.callsOf('emitObjectsUpdated')).toEqual([
        [[{ object: peer.widget('w'), changedProperties: ['data'] }], { type: 'agent', agentId: 'agent', actionType: 'addObject' }],
      ]);
    });
  });

  it('adds widgets of a workspace that is opened for the first time', async () => {
    peer.engine.widgets = [createDefinition()];
    const saved = peer.widget('w')!.serialize();
    await peer.open();
    const workspace = new UpmadeWorkspace({ id: 'ws', name: 'Board' });
    workspace.objects = [revive(saved)];
    await (peer.core as any).seedWorkspaceObjects(workspace, peer.map);
    expect(peer.widget('w')!.data).toEqual(saved.data);
  });
});
