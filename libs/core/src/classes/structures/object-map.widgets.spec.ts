import * as Y from 'yjs';
import { createDefinition, sync, syncAll, useSameRealmClone, WidgetPeer } from '../../__fixtures__/widget-board';
import type { ISyncProvider, ProviderConfig } from '../../interfaces/sync-provider.interface';
import type { UpmadeWidgetDataChangeEvent } from '../../interfaces/widget-data.interface';
import type { UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import { UpmadeReviver } from '../core/reviver.class';
import { UpmadeWidgetObject } from '../objects/widget-object.class';

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

/** A definition whose data may be anything. */
const freeForm = (initial: Record<string, unknown> = {}, version = 1): UpmadeWidgetDefinition => createDefinition({ data: { version, schema: { type: 'object' }, initial } });

describe('UpmadeObjectMap: widgets (real Yjs)', () => {
  let restoreClone: () => void;
  let ada: WidgetPeer;
  let ben: WidgetPeer;

  /** What changed, as listeners of a board hear it. */
  const listen = (peer: WidgetPeer): UpmadeWidgetDataChangeEvent[] => {
    const events: UpmadeWidgetDataChangeEvent[] = [];
    peer.map.onWidgetDataChange(event => events.push(event));
    return events;
  };
  const dataOf = (peer: WidgetPeer, id = 'w'): unknown => peer.map.getWidgetData(id)?.data;
  const update = (peer: WidgetPeer, patch: unknown, options?: { group?: string; history?: boolean }) => {
    const result = peer.map.updateWidgetData('w', [patch], options);
    expect(result.error).toBeUndefined();
    return result.patch;
  };
  /** Both boards with the same widget `w`, which nobody can undo any more. */
  const share = (data?: Record<string, unknown>): void => {
    ada.add({ id: 'w', data });
    syncAll(ada, ben);
    ada.map.clearHistory();
  };
  const removeWidget = (peer: WidgetPeer) => {
    peer.map.remove(object => object.id === 'w');
    peer.map.stopUndoCapturing();
  };
  /** Adds a saved widget, as an import does it. */
  const addAgain = (peer: WidgetPeer, saved: Record<string, unknown>) => {
    peer.core.addObject(new UpmadeReviver(peer.core).revive(saved));
    peer.map.stopUndoCapturing();
  };
  /** Ben has version 2 of the widget and converts the data. */
  const convertAsBen = (data: Record<string, unknown>) => {
    ben.engine.widgets = [freeForm({}, 2)];
    sync(ada, ben);
    expect(ben.map.storeConvertedWidgetData('w', 2, data, dataOf(ben)).error).toBeUndefined();
    sync(ben, ada);
  };
  const reopen = async (...definitions: UpmadeWidgetDefinition[]): Promise<void> => {
    for (const peer of [ada, ben]) {
      peer.engine.widgets = definitions;
      await peer.open();
    }
  };

  beforeAll(() => (restoreClone = useSameRealmClone()));
  afterAll(() => restoreClone());

  beforeEach(async () => {
    [ada, ben] = [await WidgetPeer.create('ada'), await WidgetPeer.create('ben')];
  });

  afterEach(() => {
    ada.close();
    ben.close();
    jest.restoreAllMocks();
  });

  describe('storage', () => {
    it('keeps position and data apart, and the data flat', () => {
      ada.add({ id: 'w', x: 5, data: { items: { a: { text: 'Buy milk', done: false } } } });
      const { objects, widgetData } = ada.stored;
      expect(objects.w).toMatchObject({ __class__: 'UpmadeWidgetObject', widgetId: 'acme.checklist', translateX: 5 });
      expect(objects.w).not.toHaveProperty('data');
      expect(objects.w).not.toHaveProperty('dataVersion');
      expect(widgetData.w).toEqual({
        version: 1,
        data: { 'title': 'To do', 'items': {}, 'items/a': {}, 'items/a/text': 'Buy milk', 'items/a/done': false },
      });
    });

    it('merges what two people change at once', () => {
      share({ items: { a: { text: 'Milk', done: false }, b: { text: 'Bread' } } });
      update(ada, { items: { a: { text: 'Oat milk' }, c: { text: 'Ada' } } });
      update(ben, { items: { a: { done: true }, b: null, d: { text: 'Ben' } } });
      ben.moveTo('w', 50);
      syncAll(ada, ben);
      const expected = { title: 'To do', items: { a: { text: 'Oat milk', done: true }, c: { text: 'Ada' }, d: { text: 'Ben' } } };
      expect(dataOf(ada)).toEqual(expected);
      expect(dataOf(ben)).toEqual(expected);
      expect(ada.widget('w')!.translateX).toBe(50);
    });

    it('keeps both sides when two people add to the same new object, and drops changes of a deleted one', async () => {
      await reopen(freeForm({ el: { a: { x: 1 } } }));
      share();
      update(ada, { styles: { bold: true }, el: { a: null } });
      update(ben, { styles: { color: 'red' }, el: { a: { x: 2 } } });
      syncAll(ada, ben);
      expect(dataOf(ada)).toEqual({ styles: { bold: true, color: 'red' }, el: {} });
      expect(dataOf(ben)).toEqual(dataOf(ada));
    });

    it('hides a widget that one person deletes while another moves it', () => {
      share();
      ada.map.remove(object => object.id === 'w');
      ben.moveTo('w', 50);
      syncAll(ada, ben);
      for (const peer of [ada, ben]) {
        expect(peer.widget('w')).toBeUndefined();
        expect(peer.map.getWidgetData('w')).toBeNull();
        expect(peer.map.updateWidgetData('w', [{ title: 'x' }])).toMatchObject({ error: { code: 'gone' } });
      }
    });

    it('shows a widget once its data has arrived', () => {
      ada.map.transaction(() => undefined);
      const object = UpmadeWidgetObject.create(ada.core, 'acme.checklist');
      ben.doc.transact(() => ben.doc.getMap('objects').set('w', { ...object.serializeWithoutData(), id: 'w' }), 'network');
      expect(ben.widget('w')).toBeUndefined();
      expect(ben.callsOf('emitObjectsAdded')).toEqual([]);

      const entry = new Y.Map();
      ben.doc.transact(() => {
        entry.set('version', 1);
        entry.set('data', new Y.Map([['title', 'Late']]));
        ben.doc.getMap('widgetData').set('w', entry);
      }, 'network');
      expect(ben.widget('w')!.data).toEqual({ title: 'Late' });
      expect(ben.callsOf('emitObjectsAdded')).toEqual([[[ben.widget('w')]]]);

      ben.doc.transact(() => ben.doc.getMap('widgetData').delete('w'), 'network');
      expect(ben.widget('w')).toBeUndefined();
      expect(ben.callsOf('emitObjectsRemoved')).toHaveLength(1);
    });

    it('deletes both entries together, and brings both back', () => {
      share({ title: 'Mine' });
      ada.map.remove(object => object.id === 'w');
      expect(ada.stored).toEqual({ objects: {}, widgetData: {} });
      ada.map.undo();
      expect(ada.widget('w')!.data).toEqual({ title: 'Mine', items: {} });
      sync(ada, ben);
      expect(ben.widget('w')!.data).toEqual({ title: 'Mine', items: {} });
      ada.map.reset();
      expect(ada.stored).toEqual({ objects: {}, widgetData: {} });
    });

    it('writes a pending widget when it is committed, and nothing if it is discarded', () => {
      const create = (id: string) => {
        const widget = UpmadeWidgetObject.create(ada.core, 'acme.checklist');
        widget.id = id;
        ada.map.insert(widget, { pending: true });
      };
      create('a');
      create('b');
      expect(ada.map.updateWidgetData('a', [{ title: 'x' }])).toMatchObject({ error: { code: 'read-only' } });
      expect(ada.stored).toEqual({ objects: {}, widgetData: {} });
      ada.map.commit('a');
      ada.map.discard('b');
      expect(Object.keys(ada.stored.objects)).toEqual(['a']);
      expect(Object.keys(ada.stored.widgetData)).toEqual(['a']);
    });

    it("doesn't add a widget without data", () => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const widget = UpmadeWidgetObject.create(ada.core).deserialize<UpmadeWidgetObject>({ id: 'w', widgetId: 'acme.checklist' });
      expect(ada.map.insert(widget)).toBe(false);
      expect(ada.widget('w')).toBeUndefined();
      expect(error).toHaveBeenCalledTimes(1);
    });

    it('keeps nothing of a deleted widget once the board is opened again', () => {
      const sizeOf = (peer: WidgetPeer) => Y.encodeStateAsUpdate(peer.doc).length;
      ada.add({ id: 'w', data: { items: Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`item${index}`, { text: `Task ${index}` }])) } });
      removeWidget(ada);
      ada.map.undo();
      ada.map.redo();
      expect(sizeOf(ada)).toBeGreaterThan(50_000);
      sync(ada, ben);
      expect(sizeOf(ben)).toBeLessThan(500);
    });

    it('writes only the differences if the same widget is added again', () => {
      share({ items: { a: { text: 'x' } } });
      const saved = ada.widget('w')!.serialize();
      update(ada, { title: 'Ada', items: { b: { text: 'y' } } });
      update(ben, { items: { c: { text: 'Ben' } } });
      addAgain(ada, saved);
      expect(dataOf(ada)).toEqual({ title: 'To do', items: { a: { text: 'x' } } });
      expect(ada.map.allObjects()).toEqual([ada.widget('w')]);
      syncAll(ada, ben);
      expect(dataOf(ada)).toEqual({ title: 'To do', items: { a: { text: 'x' }, c: { text: 'Ben' } } });
      expect(dataOf(ben)).toEqual(dataOf(ada));
    });

    it('takes the data of another kind of widget with the same ID as it is', () => {
      const note = createDefinition({ id: 'acme.note' });
      ada.engine.widgets = [createDefinition(), note];
      share({ title: 'List' });
      const entry = ada.doc.getMap('widgetData').get('w');
      addAgain(ada, { ...ada.widget('w')!.serialize(), widgetId: 'acme.note' });
      expect(ada.doc.getMap('widgetData').get('w')).not.toBe(entry);
      expect(ada.widget('w')).toMatchObject({ widgetId: 'acme.note', data: { title: 'List' } });
    });

    it('stores the same text for everybody if an emoji was cut in half', () => {
      share();
      expect(update(ada, { title: '😀😀'.slice(0, 3) })).toEqual({ title: '😀\uFFFD' });
      sync(ada, ben);
      expect(dataOf(ada)).toEqual({ title: '😀\uFFFD', items: {} });
      expect(dataOf(ben)).toEqual(dataOf(ada));
    });

    it('opens a saved board with its widgets', () => {
      share({ title: 'Mine' });
      const saved = Y.encodeStateAsUpdate(ada.doc);
      class Saved implements ISyncProvider {
        readonly type = 'local';
        constructor(
          _name: string,
          private readonly doc: Y.Doc,
        ) {}
        async connect(): Promise<void> {
          Y.applyUpdate(this.doc, saved, this);
        }
        disconnect(): void {}
        async reconnect(): Promise<void> {}
        destroy(): void {}
      }
      return ben.open([Saved]).then(() => expect(ben.widget('w')!.data).toEqual({ title: 'Mine', items: {} }));
    });
  });

  describe('updates', () => {
    it('checks the result against the schema and writes nothing if it does not fit', () => {
      share({ items: { a: { text: 'Milk' } } });
      const before = Y.encodeStateVector(ada.doc);
      expect(ada.map.updateWidgetData('w', [{ title: 'New' }, { items: { b: { done: true } } }])).toEqual({
        error: { code: 'invalid', message: expect.any(String), path: expect.stringContaining('items/b') },
      });
      expect(ada.map.updateWidgetData('w', [JSON.parse('{"__proto__":{"x":1}}')])).toMatchObject({ error: { code: 'invalid' } });
      expect(ada.map.updateWidgetData('w', [{ title: 'x'.repeat(1024 * 1024) }])).toMatchObject({ error: { code: 'too-large' } });
      expect(ada.map.updateWidgetData('nobody', [{}])).toMatchObject({ error: { code: 'gone' } });
      expect(Y.encodeStateVector(ada.doc)).toEqual(before);
      expect(ada.map.canUndo()).toBe(false);
    });

    it('returns what changed, and writes nothing if that is nothing', () => {
      share();
      expect(update(ada, { title: 'To do', items: { a: { text: 'x' } } })).toEqual({ items: { a: { text: 'x' } } });
      const before = Y.encodeStateVector(ada.doc);
      expect(update(ada, { title: 'To do' })).toEqual({});
      expect(Y.encodeStateVector(ada.doc)).toEqual(before);
    });

    it('refuses to change data it does not understand', () => {
      share();
      const code = () => ada.map.updateWidgetData('w', [{ title: 'x' }]).error?.code;
      const message = () => ada.map.updateWidgetData('w', [{ title: 'x' }]).error?.message;
      ada.engine.widgets = [];
      expect(code()).toBe('read-only');
      expect(message()).toContain('is not registered');
      ada.engine.widgets = [freeForm({}, 2)];
      expect(message()).toContain('has to be converted first');
      ada.widget('w')!.adoptData({}, 3);
      expect(message()).toContain('of a later version');
    });

    it('tells everyone who changed what, with the exact difference', () => {
      share();
      const [onAda, onBen] = [listen(ada), listen(ben)];
      update(ada, { title: 'Ada', items: { a: { text: 'x' } } });
      sync(ada, ben);
      ada.map.undo();
      sync(ada, ben);
      const added = { title: 'Ada', items: { a: { text: 'x' } } };
      const removed = { title: 'To do', items: { a: null } };
      expect(onAda.map(({ origin, patch }) => [origin, patch])).toEqual([
        ['user', added],
        ['history', removed],
      ]);
      expect(onBen.map(({ origin, patch }) => [origin, patch])).toEqual([
        ['remote', added],
        ['remote', removed],
      ]);
      expect(onBen[0]).toMatchObject({ objectId: 'w', data: added, version: 1 });
    });

    it('reports changes while a synced move replaces the object', () => {
      share();
      const events = listen(ben);
      const before = ben.widget('w');
      ada.moveTo('w', 50);
      update(ada, { title: 'Ada' });
      sync(ada, ben);
      expect(ben.widget('w')).not.toBe(before);
      expect(ben.widget('w')).toMatchObject({ translateX: 50, data: { title: 'Ada' } });
      expect(events.map(({ patch }) => patch)).toEqual([{ title: 'Ada' }]);
    });

    it('reports a deletion that was undone as the difference, if both arrive together', () => {
      share();
      const events = listen(ben);
      ada.map.remove(object => object.id === 'w');
      ada.map.undo();
      update(ada, { title: 'Ada' });
      sync(ada, ben);
      expect(events.map(({ patch }) => patch)).toEqual([{ title: 'Ada' }]);
    });

    it('delivers changes in order, also those that a listener makes', () => {
      share();
      const seen: string[] = [];
      ada.map.onWidgetDataChange(({ data }) => {
        if (data.title === 'first') {
          update(ada, { title: 'second' });
        }
      });
      const stop = ada.map.onWidgetDataChange(({ data }) => seen.push(data.title as string));
      update(ada, { title: 'first' });
      expect(seen).toEqual(['first', 'second']);
      stop();
      update(ada, { title: 'third' });
      expect(seen).toHaveLength(2);
    });

    it('emits one objectsUpdated event with "data" per change', () => {
      share();
      ada.calls.length = ben.calls.length = 0;
      update(ada, { title: 'Ada' });
      sync(ada, ben);
      for (const peer of [ada, ben]) {
        expect(peer.callsOf('emitObjectsUpdated')).toEqual([[[{ object: peer.widget('w'), changedProperties: ['data'] }]]]);
      }
      expect(ada.callsOf('emitObjectsChange')).toHaveLength(1);
    });

    it("doesn't bring back a widget that is changed and removed in one transaction", () => {
      share();
      ada.asAgent(() =>
        ada.map.transaction(() => {
          update(ada, { title: 'x' });
          ada.map.remove(object => object.id === 'w');
        }),
      );
      expect(ada.widget('w')).toBeUndefined();
      expect(ada.stored).toEqual({ objects: {}, widgetData: {} });
    });
  });

  describe('undo', () => {
    it('makes each update a step, and moves too', () => {
      share();
      update(ada, { title: '1' });
      ada.moveTo('w', 50);
      update(ada, { title: '2' });
      update(ada, { title: '3' });

      const states = Array.from({ length: 5 }, () => {
        const widget = ada.widget('w')!;
        const state = [widget.data.title, widget.translateX];
        ada.map.undo();
        return state;
      });
      expect(states).toEqual([
        ['3', 50],
        ['2', 50],
        ['1', 50],
        ['1', 0],
        ['To do', 0],
      ]);

      for (let step = 0; step < 4; step++) {
        ada.map.redo();
      }
      expect(ada.widget('w')).toMatchObject({ translateX: 50, data: { title: '3' } });
    });

    it('joins updates of a group without a time limit, until something else changes', () => {
      const now = jest.spyOn(Date, 'now');
      share();
      const type = (title: string) => {
        update(ada, { title }, { group: 'typing' });
        now.mockReturnValue(Date.now() + 1e9);
      };
      type('a');
      type('ab');
      expect(ada.map.undoState.undoStackSize).toBe(1);
      ada.moveTo('w', 50);
      type('abc');
      type('abcd');
      update(ada, { title: 'abcde' }, { group: 'paste' });
      expect(ada.map.undoState.undoStackSize).toBe(4);

      const titles = [0, 1, 2, 3].map(() => {
        ada.map.undo();
        return ada.widget('w')!.data.title;
      });
      expect(titles).toEqual(['abcd', 'ab', 'ab', 'To do']);
    });

    it('leaves text that the user is typing meanwhile in one step on top', () => {
      share();
      const text = ada.add({ id: 'text' });
      ada.map.clearHistory();
      const type = (name: string) => {
        text.name = name;
        ada.map.update(text, { temporary: true });
      };
      type('a');
      update(ada, { title: '1' }, { group: 'g' });
      type('ab');
      update(ada, { title: '2' }, { group: 'g' });
      type('abc');
      expect(ada.map.undoState.undoStackSize).toBe(2);
      ada.map.consolidateTemporaryItems();
      expect(ada.widget('text')!.name).toBe('abc');

      ada.map.undo();
      expect(ada.widget('text')!.name).toBeUndefined();
      expect(ada.widget('w')!.data.title).toBe('2');
      ada.map.undo();
      expect(ada.widget('w')!.data.title).toBe('To do');
    });

    it('keeps groups of two widgets apart', () => {
      share();
      ada.add({ id: 'v' });
      ada.map.clearHistory();
      update(ada, { title: 'x' }, { group: 'g' });
      ada.map.updateWidgetData('v', [{ title: 'y' }], { group: 'g' });
      expect(ada.map.undoState.undoStackSize).toBe(2);
    });

    it('keeps background updates out of the history', () => {
      share();
      update(ada, { title: 'Mine' });
      update(ada, { items: { a: { text: 'Fetched' } } }, { history: false });
      expect(ada.map.undoState.undoStackSize).toBe(1);
      ada.map.undo();
      expect(dataOf(ada)).toEqual({ title: 'To do', items: { a: { text: 'Fetched' } } });
    });

    it("never replaces a colleague's newer value, and keeps the rest", () => {
      share();
      update(ada, { title: 'Ada', items: { a: { text: 'x' } } });
      sync(ada, ben);
      update(ben, { title: 'Ben' });
      sync(ben, ada);
      ada.map.undo();
      expect(dataOf(ada)).toEqual({ title: 'Ben', items: {} });
      ada.map.redo();
      expect(dataOf(ada)).toEqual({ title: 'Ben', items: { a: { text: 'x' } } });
    });

    it('restores the value that a colleague wrote between two updates of a group', () => {
      share();
      update(ben, { items: { b: { text: 'Ben' } } });
      sync(ben, ada);
      update(ada, { items: { b: { text: 'Ada' } } }, { group: 'g' });
      update(ada, { title: 'Ada' }, { group: 'g' });
      sync(ada, ben);
      update(ben, { title: 'Ben' });
      sync(ben, ada);
      update(ada, { title: 'Ada again' }, { group: 'g' });
      ada.map.undo();
      expect(dataOf(ada)).toEqual({ title: 'Ben', items: { b: { text: 'Ben' } } });
    });

    it('goes back to the value from before it was removed and set again', () => {
      share();
      update(ada, { title: null });
      update(ada, { title: 'Again' });
      const titles = (['undo', 'undo', 'redo', 'redo'] as const).map(direction => {
        ada.map[direction]();
        return ada.widget('w')!.data.title;
      });
      expect(titles).toEqual([undefined, 'To do', undefined, 'Again']);
    });

    it.each(['ab', null])('goes back to the value from before a group that went on with %p after an undo', title => {
      share();
      const changes = [() => removeWidget(ada), () => ada.map.transaction(() => update(ada, { title: 'b' }))];
      for (const change of changes) {
        update(ada, { title: 'a' }, { group: 'typing' });
        change();
        ada.map.undo();
        update(ada, { title }, { group: 'typing' });
        expect(ada.map.undoState.undoStackSize).toBe(1);
        ada.map.undo();
        expect(ada.widget('w')!.data.title).toBe('To do');
      }
    });

    it("doesn't bring back the object of a widget without its data after a step that was made while the data was incomplete", () => {
      share();
      ada.moveTo('w', 50);
      // For example while the updates of a colleague arrive in another order.
      ada.doc.transact(() => (ada.doc.getMap('widgetData').get('w') as Y.Map<unknown>).delete('version'), 'network');
      ada.map.undo();
      sync(ada, ben);
      ben.map.reset();
      sync(ben, ada);
      ada.map.redo();
      expect(ada.stored).toEqual({ objects: {}, widgetData: {} });
    });

    it('stops after a data step of which nothing is left', () => {
      ada.add({ id: 'w' });
      ada.moveTo('w', 50);
      update(ada, { title: 'Ada' });
      sync(ada, ben);
      update(ben, { title: 'Ben' });
      sync(ben, ada);

      ada.map.undo();
      expect(ada.widget('w')).toMatchObject({ translateX: 50, data: { title: 'Ben' } });
      ada.map.undo();
      expect(ada.widget('w')).toMatchObject({ translateX: 0, data: { title: 'Ben' } });
    });

    it('goes on after an empty step of other objects, as without widgets', () => {
      share();
      ada.moveTo('w', 50);
      const [line] = [ada.add({ id: 'gone' })];
      ada.map.clearHistory();
      ada.moveTo('w', 70);
      ada.moveTo('gone', 5);
      syncAll(ada, ben);
      ben.map.remove(object => object.id === line.id);
      syncAll(ada, ben);
      ada.map.undo();
      expect(ada.widget('gone')).toBeUndefined();
      expect(ada.stored.objects).not.toHaveProperty('gone');
      expect(ada.widget('w')!.translateX).toBe(50);
    });

    it('hides what others changed in an element when its creation is undone, until redo', () => {
      share();
      update(ada, { items: { a: { text: 'Milk' } } });
      sync(ada, ben);
      update(ben, { items: { a: { done: true } } });
      sync(ben, ada);
      ada.map.undo();
      expect(dataOf(ada)).toEqual({ title: 'To do', items: {} });
      ada.map.redo();
      expect(dataOf(ada)).toEqual({ title: 'To do', items: { a: { text: 'Milk', done: true } } });
    });

    it('undoes the creation of a widget only while nobody else has changed it', () => {
      ada.add({ id: 'w' });
      ada.map.undo();
      expect(ada.widget('w')).toBeUndefined();
      ada.map.redo();
      expect(ada.widget('w')!.data).toEqual({ title: 'To do', items: {} });

      sync(ada, ben);
      update(ben, { title: 'Ben' });
      sync(ben, ada);
      ada.map.undo();
      expect(ada.widget('w')!.data.title).toBe('Ben');
      expect(ada.map.canUndo()).toBe(false);
    });

    it.each([
      ['moved it', () => ben.moveTo('w', 50)],
      ['changed its data', () => update(ben, { title: 'Ben' })],
    ])('keeps a new widget after a colleague %s', (_name, change) => {
      ada.add({ id: 'w' });
      sync(ada, ben);
      change();
      sync(ben, ada);
      ada.map.undo();
      expect(ada.widget('w')).toBeDefined();
    });

    it('keeps a new widget after an agent changed it', () => {
      ada.add({ id: 'w' });
      ada.asAgent(() => update(ada, { title: 'Agent' }));
      ada.map.undo();
      expect(ada.widget('w')!.data.title).toBe('Agent');
    });

    it.each([
      ['changed', 'Ada'],
      // Here Yjs itself wouldn't notice the newer value.
      ['removed', null],
    ])("keeps a colleague's newer value if the %s one was deleted and restored with the widget", (_name, title) => {
      share();
      update(ada, { title });
      ada.map.remove(object => object.id === 'w');
      ada.map.stopUndoCapturing();
      ada.map.undo();
      sync(ada, ben);
      update(ben, { title: 'Ben' });
      sync(ben, ada);
      ada.map.undo();
      expect(ada.widget('w')!.data.title).toBe('Ben');
    });

    it('restores a deleted widget after the document has been cleaned up', () => {
      share({ items: { a: { text: 'x' } } });
      update(ada, { items: { b: { text: 'y' } } });
      ada.map.remove(object => object.id === 'w');
      ada.map.stopUndoCapturing();
      syncAll(ada, ben);
      ada.map.undo();
      ada.map.undo();
      expect(dataOf(ada)).toEqual({ title: 'To do', items: { a: { text: 'x' } } });
      syncAll(ada, ben);
      expect(dataOf(ben)).toEqual(dataOf(ada));
    });

    it('goes on when a colleague has deleted a widget that was restored', () => {
      share();
      update(ada, { title: 'one' });
      removeWidget(ada);
      ada.map.undo();
      // Undone and written again, so that no step needs the restored data any more.
      update(ada, { title: 'two' });
      ada.map.undo();
      update(ada, { title: 'three' });
      syncAll(ada, ben);
      removeWidget(ben);
      sync(ben, ada);
      while (ada.map.canUndo()) {
        ada.map.undo();
      }
      expect(ada.map.allObjects()).toEqual([]);
    });

    it('brings back a widget whose move is undone while a colleague restores it', () => {
      share();
      // The higher client id wins.
      ada.doc.clientID = ben.doc.clientID + 1;
      ada.moveTo('w', 50);
      removeWidget(ben);
      sync(ben, ada);
      expect(ada.widget('w')).toBeUndefined();
      ada.map.undo();
      ben.map.undo();
      syncAll(ada, ben);
      expect(ada.widget('w')).toBeDefined();
      expect(ben.widget('w')).toBeDefined();
    });

    it('deletes the object of a widget that a colleague has moved together with its data, and restores both', () => {
      share();
      removeWidget(ada);
      ada.map.undo();
      sync(ada, ben);
      ben.moveTo('w', 50);
      sync(ben, ada);
      ada.map.redo();
      expect(ada.stored).toEqual({ objects: {}, widgetData: {} });
      ada.map.undo();
      expect(ada.widget('w')).toMatchObject({ translateX: 50, data: { title: 'To do' } });
    });

    it("keeps a colleague's work when adding the same widget again is undone", () => {
      share();
      const saved = ada.widget('w')!.serialize() as Record<string, any>;
      addAgain(ada, { ...saved, translateX: 50, data: { title: 'Import', items: {} } });
      sync(ada, ben);
      update(ben, { items: { b: { text: 'Ben' } } });
      sync(ben, ada);
      ada.map.undo();
      expect(ada.widget('w')).toMatchObject({ translateX: 0, data: { title: 'To do', items: { b: { text: 'Ben' } } } });
      ada.map.redo();
      expect(ada.widget('w')).toMatchObject({ translateX: 50, data: { title: 'Import', items: { b: { text: 'Ben' } } } });
    });

    it('undoes the creation only while nobody else has changed the widget, also if it was deleted and added again', () => {
      const saved = ada.add({ id: 'w' }).serialize() as Record<string, unknown>;
      sync(ada, ben);
      update(ben, { title: 'Ben' });
      sync(ben, ada);
      removeWidget(ada);
      addAgain(ada, saved);
      ada.map.undo();
      expect(ada.widget('w')).toBeUndefined();
      ada.map.undo();
      ada.map.undo();
      expect(dataOf(ada)).toEqual({ title: 'Ben', items: {} });
    });

    it('undoes and redoes the replacement of a widget only while nobody else has changed it', () => {
      const imported = { ...ada.add({ id: 'w' }).serialize(), data: { old: true }, dataVersion: 7 };
      const change = (title: string) => {
        sync(ada, ben);
        ben.engine.widgets = [freeForm({}, ben.map.getWidgetData('w')!.version)];
        update(ben, { title });
        sync(ben, ada);
      };
      sync(ada, ben);
      addAgain(ada, imported);
      expect(ada.map.getWidgetData('w')).toEqual({ data: { old: true }, version: 7 });
      ada.map.undo();
      expect(ada.map.getWidgetData('w')).toEqual({ data: { title: 'To do', items: {} }, version: 1 });
      ada.map.redo();
      change('Ben');
      ada.map.undo();
      expect(ada.map.getWidgetData('w')).toEqual({ data: { old: true, title: 'Ben' }, version: 7 });

      // As `updateWorkspace()` does it.
      ada.map.transaction(() => {
        ada.map.remove(object => object.id === 'w');
        addAgain(ada, { ...imported, dataVersion: 8 });
      });
      ada.map.undo();
      change('Ben again');
      ada.map.redo();
      expect(ada.map.getWidgetData('w')).toEqual({ data: { old: true, title: 'Ben again' }, version: 7 });
    });
  });

  describe('agents', () => {
    beforeEach(() => share());

    it('have a history of their own, which leaves the values of people alone', () => {
      const events = listen(ada);
      ada.asAgent(() => update(ada, { title: 'Agent', items: { a: { text: 'x' } } }));
      expect(ada.map.canUndo()).toBe(false);
      update(ada, { title: 'Ada' });

      expect(ada.map.undoAgent('agent').status).toBe('done');
      expect(dataOf(ada)).toEqual({ title: 'Ada', items: {} });
      expect(events.map(({ origin }) => origin)).toEqual(['agent', 'user', 'history']);
    });

    it('get a conflict when nothing of their step is left', () => {
      ada.asAgent(() => update(ada, { title: 'First' }));
      ada.asAgent(() => update(ada, { title: 'Second' }));
      update(ada, { title: 'Ada' });
      expect(ada.map.undoAgent('agent').status).toBe('conflict');
      expect(ada.widget('w')!.data.title).toBe('Ada');
      expect(ada.map.getAgentUndoStackLength('agent')).toBe(1);
    });

    it('get a conflict when they undo the creation of a widget that a person changed', () => {
      ada.asAgent(() => ada.add({ id: 'new' }));
      ada.map.updateWidgetData('new', [{ title: 'Ada' }]);
      expect(ada.map.undoAgent('agent').status).toBe('conflict');
      expect(ada.widget('new')!.data.title).toBe('Ada');
    });

    it('get a conflict when they undo the creation of a widget that a colleague moved while it was deleted', () => {
      // The higher client id wins.
      ben.doc.clientID = ada.doc.clientID + 1;
      ada.asAgent(() => ada.add({ id: 'new' }));
      sync(ada, ben);
      ada.map.undoAgent('agent');
      ben.moveTo('new', 70);
      syncAll(ada, ben);
      expect(ada.widget('new')).toBeUndefined();

      expect(ada.map.redoAgent('agent').status).toBe('done');
      expect(ada.map.changesOnlyWidgetData('agent', 'undo')).toBe(false);
      expect(ada.map.undoAgent('agent').status).toBe('conflict');
      expect(ada.widget('new')!.translateX).toBe(70);
    });

    it('delete a widget of others again when they redo it, unless someone has changed the widget since', () => {
      ada.asAgent(() => removeWidget(ada));
      expect(ada.map.undoAgent('agent').status).toBe('done');
      expect(ada.map.redoAgent('agent').status).toBe('done');
      expect(ada.widget('w')).toBeUndefined();
      expect(ada.map.undoAgent('agent').status).toBe('done');
      update(ada, { title: 'Ada' });
      expect(ada.map.redoAgent('agent').status).toBe('conflict');
      expect(dataOf(ada)).toEqual({ title: 'Ada', items: {} });
    });

    it('bring back a widget with its data, also if a colleague has moved and deleted it at the same time', () => {
      // The higher client id wins.
      ben.doc.clientID = ada.doc.clientID + 1;
      ada.asAgent(() => removeWidget(ada));
      ben.moveTo('w', 50);
      removeWidget(ben);
      syncAll(ada, ben);
      expect(ada.map.undoAgent('agent').status).toBe('done');
      expect(dataOf(ada)).toEqual({ title: 'To do', items: {} });
    });

    it("don't bring back the object of a widget without its data", () => {
      removeWidget(ada);
      ada.asAgent(() => {
        ada.add({ id: 'new' });
        sync(ada, ben);
        ben.moveTo('new', 50);
        sync(ben, ada);
        ada.map.remove(object => object.id === 'new');
      });
      ada.map.undoAgent('agent');
      expect(ada.stored).toEqual({ objects: {}, widgetData: {} });
    });

    it('have the last word when they remove a value that the user changed twice in one step', () => {
      update(ada, { title: 'a' }, { group: 'typing' });
      update(ada, { title: 'ab' }, { group: 'typing' });
      ada.asAgent(() => update(ada, { title: null }));
      ada.map.undo();
      expect(dataOf(ada)).toEqual({ items: {} });
    });

    it('undo their move, also if a colleague moved the widget at the same time and lost', () => {
      // The higher client id wins.
      ada.doc.clientID = ben.doc.clientID + 1;
      ada.asAgent(() => ada.moveTo('w', 50));
      ben.moveTo('w', 70);
      syncAll(ada, ben);
      expect(ada.widget('w')!.translateX).toBe(50);
      expect(ada.map.undoAgent('agent').status).toBe('done');
      expect(ada.widget('w')?.translateX).toBe(0);
    });

    it("leave a colleague's newer position alone", () => {
      const length = ada.map.getAgentUndoStackLength('agent');
      ada.asAgent(() =>
        ada.map.transaction(() => {
          ada.moveTo('w', 50);
          update(ada, { title: 'Agent' });
        }),
      );
      sync(ada, ben);
      ben.moveTo('w', 70);
      sync(ben, ada);
      ada.map.rollbackAgent('agent', length);
      expect(ada.widget('w')).toMatchObject({ translateX: 70, data: { title: 'To do' } });
    });

    it('record a widget whose data they change as updated', () => {
      const origin = ada.map.getAgentOrigin('agent')!;
      origin.startRecording();
      ada.asAgent(() => update(ada, { title: 'Agent' }));
      expect(origin.hasDataChange('w')).toBe(true);
      expect(ada.callsOf('emitObjectsUpdated')).toEqual([]);
    });

    it('can be rolled back without events', () => {
      const length = ada.map.getAgentUndoStackLength('agent');
      ada.asAgent(() => update(ada, { title: '1' }));
      ada.asAgent(() => ada.add({ id: 'new' }));
      ada.calls.length = 0;
      ada.map.rollbackAgent('agent', length);
      expect(ada.widget('new')).toBeUndefined();
      expect(ada.widget('w')!.data.title).toBe('To do');
      expect(ada.callsOf('emitObjectsUpdated')).toEqual([]);
      expect(ada.callsOf('emitObjectsRemoved')).toEqual([]);
    });

    it('keep a widget that a person changed when they are rolled back, but nothing else', () => {
      const length = ada.map.getAgentUndoStackLength('agent');
      ada.asAgent(() =>
        ada.map.transaction(() => {
          ada.add({ id: 'kept' });
          ada.add({ id: 'dropped' });
          ada.map.updateWidgetData('kept', [{ items: { a: { text: 'Agent' } } }]);
        }),
      );
      ada.map.updateWidgetData('kept', [{ title: 'Ada' }]);
      ada.map.rollbackAgent('agent', length);
      expect(ada.widget('dropped')).toBeUndefined();
      expect(ada.widget('kept')!.data).toEqual({ title: 'Ada', items: { a: { text: 'Agent' } } });
      expect(Object.keys(ada.stored.widgetData).sort()).toEqual(['kept', 'w']);
    });

    it('hand their step to the user, whose undo takes back a widget they created', () => {
      ada.asAgent(() => ada.add({ id: 'new' }));
      ada.asAgent(() => ada.map.updateWidgetData('new', [{ title: 'Agent' }]));
      ada.map.moveActorStepToUser('agent', { fromLength: 0, userIndex: ada.map.undoState.undoStackSize });
      ada.map.undo();
      expect(ada.widget('new')).toBeUndefined();
      ada.map.redo();
      expect(ada.widget('new')!.data.title).toBe('Agent');
    });
  });

  describe('versions', () => {
    /** A provider that says itself when it has synced. */
    class Network implements ISyncProvider {
      static last: Network;
      readonly type = 'network';
      readonly synced: Promise<void>;
      finish!: () => void;
      fail!: (error: Error) => void;
      constructor() {
        Network.last = this;
        this.synced = new Promise((resolve, reject) => {
          this.finish = resolve;
          this.fail = reject;
        });
      }
      async connect(): Promise<void> {}
      disconnect(): void {}
      async reconnect(): Promise<void> {}
      destroy(): void {}
    }
    /** A provider of an app that doesn't know `synced`. */
    const plain = (connect: () => Promise<void>): ProviderConfig => ({
      type: 'network',
      create: () => ({ type: 'network', connect, disconnect: () => undefined, reconnect: async () => undefined, destroy: () => undefined }),
    });
    const open = async (...providers: ProviderConfig[]) => {
      await ada.open(providers);
      ada.add({ id: 'w', data: { items: { a: { text: 'x' } } } });
      ada.map.clearHistory();
    };
    const convert = (version = 2, from = dataOf(ada)) => ada.map.storeConvertedWidgetData('w', version, { name: 'To do', items: { a: { text: 'x' } } }, from);

    it('stores converted data once every network provider has synced, as a difference without an undo step', async () => {
      await open({ type: 'network', create: () => new Network() });
      await ada.map.whenNetworkSynced();
      expect(ada.map.isFullySynced).toBe(false);
      expect(convert()).toMatchObject({ error: { code: 'read-only' } });

      Network.last.finish();
      await expect(ada.map.whenFullySynced()).resolves.toBe(true);
      const events = listen(ada);
      const item = (ada.doc.getMap('widgetData').get('w') as any).get('data')._map.get('items/a/text');
      expect(convert()).toEqual({ patch: { title: null, name: 'To do' } });
      expect(ada.map.getWidgetData('w')).toEqual({ version: 2, data: { name: 'To do', items: { a: { text: 'x' } } } });
      expect(events).toEqual([expect.objectContaining({ patch: { title: null, name: 'To do' }, version: 2 })]);
      expect(item.deleted).toBe(false);
      expect(ada.map.canUndo()).toBe(false);
    });

    it('reports a conversion that changes only the version', async () => {
      await open();
      await ada.map.whenFullySynced();
      const events = listen(ada);
      expect(ada.map.storeConvertedWidgetData('w', 2, dataOf(ada), dataOf(ada))).toEqual({ patch: {} });
      expect(events).toEqual([expect.objectContaining({ patch: {}, version: 2 })]);
    });

    it('stores nothing if the data has changed or someone else converted it', async () => {
      await open();
      await ada.map.whenFullySynced();
      const from = dataOf(ada);
      update(ada, { title: 'Newer' });
      expect(convert(2, from)).toMatchObject({ error: { code: 'failed' } });
      expect(convert().error).toBeUndefined();
      expect(convert()).toMatchObject({ error: { code: 'failed' } });
      expect(ada.map.storeConvertedWidgetData('w', 3, 'text', dataOf(ada))).toMatchObject({ error: { code: 'invalid' } });
    });

    it('counts a connection as synced without "synced", but not a failed one', async () => {
      await open(plain(async () => undefined));
      await expect(ada.map.whenFullySynced()).resolves.toBe(true);

      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      await open(plain(() => Promise.reject(new Error('offline'))));
      await expect(ada.map.whenFullySynced()).resolves.toBe(false);
      expect(convert()).toMatchObject({ error: { code: 'read-only' } });

      await open({ type: 'network', create: () => new Network() });
      Network.last.fail(new Error('refused'));
      await expect(ada.map.whenFullySynced()).resolves.toBe(false);
    });

    it('removes data without an object after the sync, without an undo step', async () => {
      await open({ type: 'network', create: () => new Network() });
      ada.doc.transact(() => {
        const entry = new Y.Map();
        ada.doc.getMap('widgetData').set('leftover', entry);
      }, 'network');
      Network.last.finish();
      await ada.map.whenFullySynced();
      expect(Object.keys(ada.stored.widgetData)).toEqual(['w']);
      expect(ada.map.canUndo()).toBe(false);
    });

    describe('leave steps of another version out', () => {
      const converted = { name: 'To do', items: { a: { label: 'x' } } };
      beforeEach(() => share({ items: { a: { text: 'x' } } }));

      it('when the user undoes and redoes', () => {
        update(ada, { title: null });
        update(ada, { items: { b: { text: 'y' } } });
        ada.map.undo();
        convertAsBen(converted);
        ada.map.redo();
        ada.map.undo();
        expect(ada.map.canUndo()).toBe(false);
        expect(ada.map.getWidgetData('w')).toEqual({ version: 2, data: converted });
      });

      it('but undo what else they did', () => {
        ada.map.transaction(() => {
          ada.widget('w')!.updatePosition(50, 0);
          update(ada, { title: null });
        });
        convertAsBen(converted);
        ada.map.undo();
        expect(ada.widget('w')).toMatchObject({ translateX: 0, data: converted });
        ada.map.redo();
        expect(ada.widget('w')).toMatchObject({ translateX: 50, data: converted });
      });

      it('when an agent undoes, or its action is rolled back', () => {
        ada.asAgent(() => update(ada, { title: null }));
        ada.asAgent(() => update(ada, { items: { b: { text: 'y' } } }));
        convertAsBen(converted);
        ada.map.rollbackAgent('agent', 1);
        expect(ada.map.undoAgent('agent').status).toBe('conflict');
        expect(dataOf(ada)).toEqual(converted);
      });

      it('when the steps of an agent become one of the user', () => {
        ada.asAgent(() => ada.add({ id: 'new' }));
        ada.asAgent(() => update(ada, { title: null }));
        ada.map.moveActorStepToUser('agent', { fromLength: 0, userIndex: 0 });
        convertAsBen(converted);
        ada.map.undo();
        expect(dataOf(ada)).toEqual(converted);
      });

      it('unless they bring back or remove the widget as a whole', () => {
        removeWidget(ada);
        ada.map.undo();
        convertAsBen(converted);
        ada.map.redo();
        expect(ada.widget('w')).toBeUndefined();
        ada.map.undo();
        expect(ada.map.getWidgetData('w')).toEqual({ version: 2, data: converted });
      });
    });

    it('moves, copies and deletes widgets that are not registered, with their data', () => {
      share({ title: 'Mine' });
      ada.engine.widgets = [];
      ada.moveTo('w', 50);
      const [copy] = ada.core.clipboardManager.createCopies([ada.widget('w')!]);
      ada.core.clipboardManager.insertCopies([copy], 10, 10);
      expect(copy).toMatchObject({ widgetId: 'acme.checklist', data: { title: 'Mine' } });
      expect(copy.id).not.toBe('w');
      expect(ada.stored.widgetData[copy.id]).toEqual(ada.stored.widgetData.w);
      ada.map.remove(object => object.id === 'w');
      expect(Object.keys(ada.stored.widgetData)).toEqual([copy.id]);
    });
  });

  it("doesn't show widgets whose data is broken", () => {
    const objects = ada.doc.getMap('objects');
    const widgetData = ada.doc.getMap('widgetData');
    ada.doc.transact(() => {
      ['a', 'b', 'c'].forEach(id => objects.set(id, { __class__: 'UpmadeWidgetObject', id, widgetId: 'acme.checklist' }));
      widgetData.set('a', 'text');
      widgetData.set(
        'b',
        new Y.Map<unknown>([
          ['version', 'one'],
          ['data', new Y.Map()],
        ]),
      );
      widgetData.set(
        'c',
        new Y.Map<unknown>([
          ['version', 1],
          ['data', {}],
        ]),
      );
    }, 'network');
    expect(ada.map.allObjects()).toEqual([]);
    expect(() => ada.map.reset()).not.toThrow();
  });
});
