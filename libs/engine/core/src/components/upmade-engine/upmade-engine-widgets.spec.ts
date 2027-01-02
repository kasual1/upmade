// Same decorator mock as upmade-engine.spec.ts, but with the real core and real Yjs documents.
jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  Watch: () => () => {},
  Method: () => () => {},
  Listen: () => () => {},
  Event: () => () => {},
  Element: () => () => {},
}));
jest.mock('html-to-image', () => ({ toPng: jest.fn(), toSvg: jest.fn() }));
jest.mock('@upmade/core/src/configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

import { UpmadeSelectionTool, UpmadeWidgetObject, UpmadeWidgetTool, UpmadeWorkspace, createWidgetToolbarItem } from '@upmade/core';
import { UpmadeEngine } from './upmade-engine';

// Not exported by the package, so only the test alias finds them.
const { createDefinition, useSameRealmClone } = jest.requireActual('@upmade/core/src/__fixtures__/widget-board');
const { FakeLocalProvider, FakeRemoteProvider } = jest.requireActual('@upmade/core/src/__fixtures__/asset-providers');
const { WidgetPage, settle } = jest.requireActual('@upmade/core/src/__fixtures__/widget-page');
const { UpmadeObjectMap } = jest.requireActual('@upmade/core/src/classes/structures/object-map.structure');

describe('UpmadeEngine: widgets', () => {
  let restoreClone: () => void;
  let engine: any;
  let map: any;

  const openEmptyBoard = async (): Promise<void> => {
    map?.destroy();
    map = new UpmadeObjectMap();
    engine.core.store.state.objects = map;
    await map.initialize(engine.core, 'ws', { providers: [] });
    const workspace = new UpmadeWorkspace({ id: 'ws', name: 'Board' });
    workspace._core = engine.core;
    engine.core.store.state.activeWorkspace = workspace;
  };
  const add = (id: string): UpmadeWidgetObject => {
    const widget = UpmadeWidgetObject.create(engine.core, 'acme.checklist', { data: { items: { a: { text: 'Milk' } } } });
    widget.id = id;
    engine.core.addObject(widget);
    map.clearHistory();
    return widget;
  };

  beforeAll(() => (restoreClone = useSameRealmClone()));
  afterAll(() => restoreClone());

  beforeEach(async () => {
    engine = new UpmadeEngine();
    engine.widgets = [createDefinition()];
    for (const event of ['objectsUpdated', 'objectsChange', 'objectsSelectionChange', 'undoStateChange']) {
      engine[event] = { emit: jest.fn() };
    }
    jest.spyOn(engine.core, 'rerender').mockImplementation(() => undefined);
    jest.spyOn(engine.core, 'initializeAssetStorage').mockResolvedValue(undefined);
    await openEmptyBoard();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    map.destroy();
  });

  it('exports widgets with their data and imports them again, also if they are not registered', async () => {
    const { data } = add('w');
    const json = await engine.exportAsJson();
    expect(JSON.parse(json).objects).toEqual([expect.objectContaining({ __class__: 'UpmadeWidgetObject', widgetId: 'acme.checklist', data, dataVersion: 1 })]);

    engine.widgets = [];
    await openEmptyBoard();
    await expect(engine.loadObjectsFromJson(json)).resolves.toBe(1);
    expect(map.findById('w')).toMatchObject({ availability: 'missing', data });
    expect(JSON.parse(await engine.exportAsJson()).objects).toEqual(JSON.parse(json).objects);
  });

  it('skips widgets of an import that have no data or data that can not be stored', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const widget = { __class__: 'UpmadeWidgetObject', widgetId: 'acme.checklist', dataVersion: 1 };
    const json = JSON.stringify({
      __class__: 'UpmadeWorkspace',
      objects: [
        { ...widget, id: 'a' },
        { ...widget, id: 'b', data: [] },
        { ...widget, id: 'c', data: {} },
      ],
    });
    await expect(engine.loadObjectsFromJson(json)).resolves.toBe(1);
    expect(map.allObjects().map(({ id }: any) => id)).toEqual(['c']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Skipped 2 object(s)'), ['a', 'b']);
  });

  describe('files', () => {
    const photo = { photo: { $asset: 'mug' }, pages: [{ $asset: 'manual' }] };
    const definition = () => createDefinition({ data: { version: 1, schema: { type: 'object' }, initial: {} } });

    const useStorage = async (...providers: unknown[]): Promise<void> => {
      engine.core.assetResolver.destroy();
      engine.core.setAssetStorageConfig({ providers: providers.map(provider => ({ create: () => provider })) });
      await engine.core.initializeAssetStorage();
    };

    beforeEach(() => {
      (engine.core.initializeAssetStorage as jest.Mock).mockRestore();
      engine.widgets = [definition()];
      // The mock document has no FileReader, and its fetch knows no data URLs.
      jest.spyOn(engine, 'blobToDataUrl').mockImplementation(async (blob: any) => `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`);
      jest.spyOn(engine, 'dataUrlToBlob').mockImplementation(async (url: any) => {
        const [, type, base64] = /^data:(.*);base64,(.*)$/.exec(url)!;
        return new Blob([Buffer.from(base64, 'base64')], { type });
      });
    });

    afterEach(() => engine.core.assetResolver.destroy());

    it('exports the files that the data of widgets refers to, and stores them on import', async () => {
      const local = new FakeLocalProvider();
      await useStorage(local);
      await local.put(new Blob(['photo'], { type: 'image/png' }), { id: 'mug', mimeType: 'image/png' });
      await local.put(new Blob(['pages'], { type: 'application/pdf' }), { id: 'manual', mimeType: 'application/pdf' });
      await local.put(new Blob(['other'], { type: 'image/png' }), { id: 'unused', mimeType: 'image/png' });
      engine.core.addObject(UpmadeWidgetObject.create(engine.core, 'acme.checklist', { data: photo }));
      // Widgets that this app doesn't have keep their files too.
      engine.widgets = [];
      const json = await engine.exportAsJson();
      expect(Object.keys(JSON.parse(json).assets).sort()).toEqual(['manual', 'mug']);

      const elsewhere = new FakeLocalProvider();
      await useStorage(elsewhere);
      await openEmptyBoard();
      await engine.loadObjectsFromJson(json);
      expect(elsewhere.meta.get('mug')).toMatchObject({ kind: 'image', size: 5 });
      expect(elsewhere.meta.get('manual')).toMatchObject({ kind: 'file', mimeType: 'application/pdf', size: 5 });
    });

    it('exports only references if everybody gets the files from a server', async () => {
      await useStorage(new FakeLocalProvider(), new FakeRemoteProvider());
      engine.core.addObject(UpmadeWidgetObject.create(engine.core, 'acme.checklist', { data: photo }));

      const exported = JSON.parse(await engine.exportAsJson());
      expect(exported.assets).toBeUndefined();
      expect(exported.objects[0].data).toEqual(photo);
    });

    it('uses the storage of the app even if something has needed storage before', async () => {
      const local = new FakeLocalProvider();
      await useStorage(new FakeLocalProvider());
      engine.assetStorageConfig = { providers: [{ create: () => local }] };
      await engine.initializeAssetStorage();

      await engine.core.assetResolver.put(new Blob(['x']), { id: 'x', mimeType: 'text/plain' });
      expect(local.meta.has('x')).toBe(true);
    });
  });

  it('reports "data" once when updateObject changes it, apart from other properties', async () => {
    const widget = add('w');
    const updates = () => engine.objectsUpdated.emit.mock.calls.flatMap(([{ objects }]: any[]) => objects.map(({ changedProperties }: any) => changedProperties));
    engine.objectsUpdated.emit.mockClear();
    await engine.updateObject(widget, { data: { title: 'New' } });
    expect(updates()).toEqual([['data']]);

    engine.objectsUpdated.emit.mockClear();
    await engine.updateObject(widget, { translateX: 5, data: { title: 'Newer' } });
    expect(updates()).toEqual([['data'], ['translateX']]);
    await expect(engine.updateObject(widget, { data: { title: 5 } })).rejects.toMatchObject({ code: 'invalid' });
  });

  describe('on the board', () => {
    type VNode = { $tag$?: string; $text$?: string; $attrs$?: Record<string, any> | null; $children$?: VNode[] | null };
    const findAll = (node: VNode | null | undefined, predicate: (node: VNode) => boolean): VNode[] =>
      !node ? [] : (predicate(node) ? [node] : []).concat(...(node.$children$ ?? []).map(child => findAll(child, predicate)));
    const hasClass = (name: string) => (node: VNode) => String(node.$attrs$?.class ?? '').split(' ').includes(name);
    let visibleIds: string[];

    /** Renders like the browser: the iframes that appear are mounted, and then the widgets hear about it. */
    const render = (): VNode => {
      const tree = engine.render() as VNode;
      for (const slot of findAll(tree, hasClass('upmade-iframe-slot'))) {
        const [{ $attrs$: wrapper }] = slot.$children$?.filter(child => child?.$attrs$) ?? [{}];
        if (wrapper && !iframes.has(wrapper.id)) {
          iframes.set(wrapper.id, new WidgetPage());
          map.findById(wrapper.id).mount(iframes.get(wrapper.id).iframe);
        }
      }
      engine.componentDidRender();
      return tree;
    };
    const iframes = new Map<string, any>();
    const framed = (tree: VNode): string[] => findAll(tree, hasClass('upmade-iframe-object')).map(({ $children$ }) => $children$![0].$attrs$!.title);
    const placeholder = (tree: VNode): string[] =>
      findAll(tree, hasClass('upmade-widget-placeholder'))
        .flatMap(node => findAll(node, child => typeof child.$text$ === 'string'))
        .map(({ $text$ }) => $text$!);

    beforeEach(() => {
      iframes.clear();
      visibleIds = ['w'];
      engine.viewport = {};
      engine.host = { shadowRoot: null };
      jest.spyOn(window, 'getComputedStyle').mockReturnValue({ getPropertyValue: () => '' } as unknown as CSSStyleDeclaration);
      jest.spyOn(engine.core.store, 'getObjectsInViewport').mockImplementation(() => map.allObjects().filter(({ id }: any) => visibleIds.includes(id)));
      jest.spyOn(engine.core.cursorManager, 'applyCursor').mockImplementation(() => undefined);
      jest.spyOn(engine, 'reportViewportChange').mockReturnValue(false);
      jest.spyOn(engine, 'scheduleObjectsInViewportCheck').mockImplementation(() => undefined);
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => engine.core.widgetManager.disconnect());

    it('runs a widget once it is visible, and from then on', () => {
      const widget = add('w');
      visibleIds = [];
      expect(framed(render())).toEqual([]);

      visibleIds = ['w'];
      expect(framed(render())).toEqual(['Checklist']);
      expect(widget.isMounted).toBe(true);

      visibleIds = [];
      expect(framed(render())).toEqual(['Checklist']);
      expect(widget.isMounted).toBe(true);
    });

    it('runs a widget that is called, wherever it is', async () => {
      engine.widgets = [createDefinition({ actions: { count: { description: 'Counts.', inputSchema: { type: 'object' } } } })];
      add('w');
      visibleIds = [];
      const result = engine.callWidget('w', 'count', {});
      expect(framed(render())).toEqual(['Checklist']);

      const page = iframes.get('w');
      page.answer = () => ({ structuredContent: 3 });
      await settle();
      await page.load();
      await page.connect();
      await expect(result).resolves.toBe(3);
    });

    it('shows a placeholder for a widget that is not registered or needs a newer version', () => {
      const widget = add('w');
      render();
      engine.widgets = [];
      const tree = render();
      expect(framed(tree)).toEqual([]);
      expect(placeholder(tree)).toEqual(['This widget is not installed']);
      expect(widget.isMounted).toBe(false);

      engine.core.localizationManager.setLocale('de');
      expect(placeholder(render())).toEqual(['Dieses Widget ist nicht installiert']);
      engine.core.localizationManager.setLocale('en');

      engine.widgets = [createDefinition({ apiVersion: 2 })];
      expect(placeholder(render())).toEqual(['This object needs a newer version']);

      engine.widgets = [createDefinition()];
      iframes.clear();
      expect(framed(render())).toEqual(['Checklist']);
    });

    it('offers to reload a widget that was stopped', () => {
      const widget = add('w');
      render();
      widget.session.stop('the test says so');
      const tree = render();
      expect(placeholder(tree)).toEqual(['This widget stopped working', 'Reload']);

      const [button] = findAll(tree, node => node.$tag$ === 'button');
      expect(button.$attrs$).toMatchObject({ 'type': 'button', 'data-upmade-overlay-control': '' });
      button.$attrs$!.onClick();
      iframes.clear();
      expect(framed(render())).toEqual(['Checklist']);
    });

    it('captures a card with the icon and title in place of a widget', async () => {
      const { toPng } = jest.requireMock('html-to-image');
      add('w');
      render();
      const { iframe } = iframes.get('w');
      Object.assign(iframe, { clientWidth: 320, clientHeight: 400 });
      const cloneNode = jest.fn();
      Object.setPrototypeOf(iframe, Object.create(Object.getPrototypeOf(iframe), { cloneNode: { value: cloneNode, writable: true, configurable: true } }));
      let card: any;
      toPng.mockImplementation(async () => (card = iframe.cloneNode(false)));

      await engine.getScreenshot('png');
      expect(card.tagName).toBe('IMG');
      expect(decodeURIComponent(card.src)).toContain('>Checklist</text>');
      expect(iframe.cloneNode).toBe(cloneNode);

      toPng.mockRejectedValue(new Error('no picture'));
      await expect(engine.getScreenshot('png')).rejects.toThrow('no picture');
      expect(iframe.cloneNode).toBe(cloneNode);
    });

    it('captures the card of a widget that is still loading, which is invisible otherwise', async () => {
      const { toPng } = jest.requireMock('html-to-image');
      add('w').opacity = 0.5;
      render();
      const styles: Record<string, string[]> = { opacity: ['0', ''] };
      const style = {
        setProperty: (name: string, value: string, priority = '') => (styles[name] = [value, priority]),
        getPropertyPriority: (name: string) => styles[name][1],
      };
      const { iframe } = iframes.get('w');
      Object.defineProperty(iframe, 'parentElement', { value: { style }, configurable: true });
      const captured: string[][] = [];
      toPng.mockImplementation(async () => captured.push(styles.opacity));

      await engine.getScreenshot('png');
      expect(captured).toEqual([['0.5', 'important']]);
      expect(styles.opacity).toEqual(['0', '']);

      toPng.mockImplementation(async () => (styles.opacity = ['0.5', '']));
      await engine.getScreenshot('png');
      expect(styles.opacity).toEqual(['0.5', '']);
    });

    it('does not reload widgets for a new list with the same definitions', async () => {
      const widget = add('w');
      render();
      await settle();
      const { srcdoc } = iframes.get('w').iframe;
      expect(srcdoc).toContain('<script>');

      engine.widgets = [...engine.widgets];
      engine.onWidgetsChange();
      render();
      await settle();
      expect(engine.core.rerender).toHaveBeenCalled();
      expect(iframes.get('w').iframe.srcdoc).toBe(srcdoc);
      expect(widget.session.state).toBe('loading');
    });
  });

  describe('methods', () => {
    beforeEach(() => {
      Object.assign(globalThis, { requestAnimationFrame: (run: () => void) => run() });
      engine.objectsAdded = { emit: jest.fn() };
    });

    it('adds a widget with its data, place and size', async () => {
      const widget = await engine.addWidget('acme.checklist', { data: { title: 'Trip' }, x: 10, y: 20, width: 400 });

      expect(map.findById(widget.id)).toMatchObject({ translateX: 10, translateY: 20, width: 400, data: { title: 'Trip', items: {} } });
      expect(engine.objectsAdded.emit).toHaveBeenCalledTimes(1);
      await expect(engine.addWidget('acme.unknown')).rejects.toMatchObject({ code: 'not-found' });
      await expect(engine.addWidget('acme.checklist', { data: { title: 1 } })).rejects.toMatchObject({ code: 'invalid' });
    });

    it('changes the data of a widget by its object or ID', async () => {
      const widget = add('w');
      await engine.updateWidget(widget, { title: 'A' });
      await engine.updateWidget('w', { items: { a: null } });
      expect(widget.data).toEqual({ title: 'A', items: {} });

      await expect(engine.updateWidget('w', { title: 1 })).rejects.toMatchObject({ name: 'UpmadeWidgetError', code: 'invalid' });
      await expect(engine.updateWidget('other', {})).rejects.toMatchObject({ code: 'gone' });
      await expect(engine.callWidget('other', 'x', {})).rejects.toMatchObject({ code: 'gone' });
      await expect(engine.exportWidget('w', 'pdf')).rejects.toMatchObject({ code: 'not-found' });
    });
  });

  describe('inserting', () => {
    it('describes the registered widgets in the language of the editor', async () => {
      engine.widgets = [createDefinition({ title: { en: 'Checklist', de: 'Liste' } }), { widget: createDefinition({ id: 'acme.note' }), insertable: false }];
      await engine.setLocale('de');
      await expect(engine.getRegisteredWidgets()).resolves.toMatchObject([
        { id: 'acme.checklist', title: 'Liste', icon: 'layoutTemplate', isInsertable: true },
        { id: 'acme.note', isInsertable: false },
      ]);
    });

    it('inserts a widget in the middle of the view and selects it', async () => {
      engine.host = Object.assign(document.createElement('div'), { closest: () => null });
      Object.assign(engine.core.store.state, { viewportWidth: 1000, viewportHeight: 700 });
      engine.objectsAdded = { emit: jest.fn() };
      engine.activeToolChange = { emit: jest.fn() };
      await engine.registerTool('selection', UpmadeSelectionTool);

      const widget = await engine.insertWidget('acme.checklist');
      expect(map.findById(widget.id)).toBe(widget);
      expect(widget).toMatchObject({ translateX: 340, translateY: 150, width: 320, height: 400 });
      expect(engine.core.store.selectedObjects).toEqual([widget]);
      await expect(engine.insertWidget('acme.removed')).rejects.toThrow('The widget "acme.removed" is not registered.');
    });

    it('registers the tool of a toolbar item, also one from another copy of the library', async () => {
      const { config, name } = createWidgetToolbarItem('acme.checklist');
      class ForeignTool {
        toolType = 'widget';
      }
      const tool = await engine.registerTool(name, ForeignTool, config);
      expect(tool).toBeInstanceOf(UpmadeWidgetTool);
      expect(tool.widget).toBe('acme.checklist');
    });

    it('lets the selection of a new widget appear once the widget can', () => {
      const widget = add('w');
      engine.core.selectObjects([widget]);
      const { selectionGroup } = engine.core.store;
      expect([widget, selectionGroup].map(object => engine.isReadyToAppear(object))).toEqual([false, false]);
      jest.spyOn(widget, 'isDocumentLoaded', 'get').mockReturnValue(true);
      expect([widget, selectionGroup].map(object => engine.isReadyToAppear(object))).toEqual([true, true]);
    });

    it('shows where a widget goes while it is dragged out and has not loaded', () => {
      const widget = add('w');
      expect(engine.isPlacingWidget(widget)).toBe(false);
      map.setActiveDrawingObject('w');
      expect(engine.isPlacingWidget(widget)).toBe(true);
      jest.spyOn(widget, 'isDocumentLoaded', 'get').mockReturnValue(true);
      expect(engine.isPlacingWidget(widget)).toBe(false);
    });
  });
});
