import { createDefinition, WidgetPeer } from '../../__fixtures__/widget-board';
import { UpmadeReviver } from '../core/reviver.class';
import { UpmadeFrameObject } from './frame-object.class';
import { UpmadeSelectionGroup } from './selection-group.class';
import { UpmadeWidgetError } from './widget-error.class';
import { UpmadeWidgetObject } from './widget-object.class';

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

describe('UpmadeWidgetObject', () => {
  let peer: WidgetPeer;

  const register = (...widgets: unknown[]): void => void (peer.engine.widgets = widgets);
  const errorOf = (run: () => unknown): UpmadeWidgetError => {
    try {
      run();
    } catch (error) {
      return error;
    }
    throw new Error('Nothing was thrown');
  };

  beforeEach(async () => {
    peer = await WidgetPeer.create();
  });

  afterEach(() => peer.close());

  describe('create', () => {
    it('starts with the size and data of the definition', () => {
      const widget = UpmadeWidgetObject.create(peer.core, 'acme.checklist');
      expect(widget).toBeInstanceOf(UpmadeFrameObject);
      expect(widget).toMatchObject({ widgetId: 'acme.checklist', width: 320, height: 400, translateX: 0, translateY: 0, workspaceId: 'ws', userId: 'me' });
      expect(widget.data).toEqual({ title: 'To do', items: {} });
      expect(widget.dataVersion).toBe(1);
      expect(widget.title).toBe('Checklist');
      expect(widget.availability).toBe('ready');
    });

    it('takes a definition, and merges the data into the initial data', () => {
      const definition = createDefinition();
      register(definition);
      const widget = UpmadeWidgetObject.create(peer.core, definition, { x: 1, y: 2, width: 3, height: 4, name: 'Mine', data: { title: null, items: { a: { text: 'Buy milk' } } } });
      expect(widget).toMatchObject({ translateX: 1, translateY: 2, width: 3, height: 4, name: 'Mine', title: 'Mine' });
      expect(widget.data).toEqual({ items: { a: { text: 'Buy milk' } } });
      expect(widget.definition).toBe(definition);
    });

    it('has the same size on the board at every zoom', () => {
      peer.core.store.state.scale = 0.5;
      expect(UpmadeWidgetObject.create(peer.core, 'acme.checklist').boundingBox).toMatchObject({ width: 320, height: 400 });
    });

    it('never shares its data with the definition or the caller', () => {
      const data = { items: { a: { text: 'Buy milk' } } };
      const widget = UpmadeWidgetObject.create(peer.core, 'acme.checklist', { data });
      data.items.a.text = 'Changed';
      expect(widget.data.items.a.text).toBe('Buy milk');
      expect(Object.isFrozen(widget.data.items)).toBe(true);
    });

    it('refuses widgets that are not registered and data that does not fit', () => {
      expect(errorOf(() => UpmadeWidgetObject.create(peer.core, 'acme.chart'))).toMatchObject({ code: 'not-found' });
      expect(errorOf(() => UpmadeWidgetObject.create(peer.core, 'acme.checklist', { data: { items: { a: {} } } }))).toMatchObject({
        code: 'invalid',
        path: expect.stringContaining('items/a'),
      });
      expect(errorOf(() => UpmadeWidgetObject.create(peer.core, 'acme.checklist', { data: JSON.parse('{"__proto__":{"x":1}}') }))).toMatchObject({ code: 'invalid' });
      expect(errorOf(() => UpmadeWidgetObject.create(peer.core, 'acme.checklist', { data: { title: 'x'.repeat(8 * 1024 * 1024) } }))).toMatchObject({ code: 'too-large' });
    });
  });

  it('tells whether it can be used', () => {
    const widget = UpmadeWidgetObject.create(peer.core, 'acme.checklist');
    const { data } = createDefinition();

    register(createDefinition({ data: { ...data, version: 2 } }));
    expect(widget.availability).toBe('outdated');
    widget.adoptData({}, 3);
    expect(widget.availability).toBe('newer');

    jest.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    register(createDefinition({ apiVersion: 99 } as any));
    expect(widget.availability).toBe('newer');
    register();
    expect(widget.availability).toBe('missing');
    expect(widget.definition).toBeUndefined();
  });

  it('has the title and icon of its widget', () => {
    const icon = 'data:image/svg+xml,%3Csvg/%3E';
    const widget = peer.add();
    expect(widget.icon).toBe('layoutTemplate');

    peer.engine.widgets = [createDefinition({ icon, title: { en: 'Checklist', de: 'Liste' } })];
    peer.core.localizationManager.setLocale('de');
    expect([widget.title, widget.icon]).toEqual(['Liste', icon]);

    peer.engine.widgets = [createDefinition({ icon: 'https://example.com/icon.png' })];
    expect(widget.icon).toBe('layoutTemplate');
    peer.engine.widgets = [];
    expect([widget.title, widget.icon]).toEqual(['acme.checklist', 'layoutTemplate']);
  });

  it('gives its minimum size to a selection of just this widget, in the pixels of the selection', () => {
    register(createDefinition({ size: { width: 320, height: 400, minWidth: 200, minHeight: 100 } }));
    const [first, second] = [peer.add(), peer.add()];
    const group = new UpmadeSelectionGroup();
    group._core = peer.core;
    group.scale = 2;

    group.objectIds = [first.id];
    expect(group.minimumSize).toEqual({ width: 400, height: 200 });
    group.objectIds = [first.id, second.id];
    expect(group.minimumSize).toBeNull();
  });

  it('shows a placeholder while it can not be used', () => {
    jest.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    const widget = peer.add();
    expect(widget.placeholder).toBeNull();

    peer.engine.widgets = [];
    expect(widget.placeholder).toBe('missing');
    peer.engine.widgets = [createDefinition({ apiVersion: 99 })];
    expect(widget.placeholder).toBe('newer');
  });

  describe('saving', () => {
    it('serializes with its data, which the entry on the board leaves out', () => {
      const widget = UpmadeWidgetObject.create(peer.core, 'acme.checklist', { name: 'Mine' });
      expect(widget.serialize()).toMatchObject({ __class__: 'UpmadeWidgetObject', widgetId: 'acme.checklist', name: 'Mine', data: { title: 'To do', items: {} }, dataVersion: 1 });
      expect(widget.serializeWithoutData()).not.toHaveProperty('data');
      expect(widget.serializeWithoutData()).not.toHaveProperty('dataVersion');
      expect(JSON.stringify(widget.serialize())).not.toContain('_core');
    });

    it('is restored with its data, also if the widget is missing', () => {
      const widget = UpmadeWidgetObject.create(peer.core, 'acme.checklist', { x: 7, data: { title: 'Mine' } });
      const saved = JSON.parse(JSON.stringify(widget.serialize()));
      register();
      const restored = new UpmadeReviver(peer.core).revive<UpmadeWidgetObject>(saved);
      expect(restored).toBeInstanceOf(UpmadeWidgetObject);
      expect(restored.serialize()).toEqual(widget.serialize());
      expect(restored.availability).toBe('missing');
    });

    it('reads nothing but its own fields', () => {
      const restored = UpmadeWidgetObject.create(peer.core).deserialize<UpmadeWidgetObject>({
        __class__: 'UpmadeWidgetObject',
        id: 'w',
        widgetId: 'acme.checklist',
        width: -1,
        translateX: 'left',
        buildDocument: 'x',
        definition: {},
        _core: {},
        serialize: 1,
      });
      expect(restored).toMatchObject({ id: 'w', width: 320, height: 240, translateX: 0, hasData: false });
      expect(typeof restored.serialize).toBe('function');
      expect(Object.keys(restored)).not.toContain('buildDocument');
      expect(restored.definition!.id).toBe('acme.checklist');
    });

    it.each([
      ['data that is no object', { data: [1], dataVersion: 1 }],
      ['data with a "__proto__" key', { data: JSON.parse('{"__proto__":{"x":1}}'), dataVersion: 1 }],
      ['no version', { data: {} }],
      ['a broken version', { data: {}, dataVersion: 1.5 }],
    ])('refuses %s', (_name, fields) => {
      expect(() => UpmadeWidgetObject.create(peer.core).deserialize({ widgetId: 'acme.checklist', ...fields })).toThrow();
    });
  });
});
