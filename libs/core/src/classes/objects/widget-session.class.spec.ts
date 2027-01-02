import { WidgetPeer, createDefinition, sync, useSameRealmClone } from '../../__fixtures__/widget-board';
import { WidgetPage, settle } from '../../__fixtures__/widget-page';
import { UpmadeDownloadHelper } from '../../helpers/download.helper';
import type { UpmadeWidgetDefinition } from '../../interfaces/widget.interface';
import type { UpmadeWidgetObject } from './widget-object.class';

const actions: UpmadeWidgetDefinition['actions'] = {
  add: {
    title: 'Add',
    description: 'Adds a task.',
    inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } },
    outputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
  },
  count: { title: 'Count', description: 'Counts tasks.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } },
};
const definition = createDefinition({
  actions,
  exports: { txt: { title: 'Text', extension: 'txt', mimeType: 'text/plain' } },
  resources: { words: () => Promise.resolve('one two') },
} as Partial<UpmadeWidgetDefinition>);

describe('UpmadeWidgetSession', () => {
  let restoreClone: () => void;
  let logged: jest.SpyInstance;
  const peers: WidgetPeer[] = [];

  const createPeer = async (widgets: Parameters<typeof WidgetPeer.create>[1]['widgets'] = [definition], name?: string): Promise<WidgetPeer> => {
    const peer = await WidgetPeer.create(name, { widgets });
    peers.push(peer);
    return peer;
  };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    restoreClone = useSameRealmClone();
    logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    peers.splice(0).forEach(peer => {
      peer.core.widgetManager.disconnect();
      peer.close();
    });
    restoreClone();
    logged.mockRestore();
    jest.useRealTimers();
  });

  describe('starting', () => {
    it('gives the page its data and context only when it asks for them', async () => {
      const peer = await createPeer();
      const object = peer.add({ data: { title: 'Trip' }, width: 300, height: 200 });
      const page = await WidgetPage.open(object);

      expect(page.iframe.srcdoc).not.toContain('Trip');
      expect(page.received).toEqual([]);
      expect(object.session.state).toBe('loading');
      expect(object.isDocumentLoaded).toBe(false);

      const result = await page.request('ui/initialize', { protocolVersion: 1, sdkVersion: '0.0.0' });
      expect(result).toMatchObject({
        protocolVersion: 1,
        widget: { id: 'acme.checklist', objectId: object.id },
        data: { title: 'Trip', items: {} },
        context: { locale: 'en', name: 'Checklist', readOnly: false, active: false, canRedo: false, size: { width: 300, height: 200 } },
        services: [],
      });
      expect(result.context.theme).toMatchObject({ name: 'light', isDark: false, tokens: { colorText: expect.any(String), radius: expect.any(String) } });
      expect(object.isDocumentLoaded).toBe(true);

      page.notify('upmade/ready', {});
      await settle();
      expect(object.session.state).toBe('ready');
    });

    it('accepts one port, and only from its own page', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = new WidgetPage();
      object.session.start();
      object.mount(page.iframe);
      await settle();

      page.sendPort({ source: {} });
      const fromElsewhere = page.request('ui/initialize', {});
      page.sendPort({ token: 'wrong' });
      const withoutToken = page.request('ui/initialize', {});
      page.sendPort();
      const first = page.request('ui/initialize', {});
      const answers: string[] = [];
      void fromElsewhere.then(() => answers.push('elsewhere'));
      void withoutToken.then(() => answers.push('without token'));
      void first.then(() => answers.push('first'));
      await settle();
      page.sendPort();
      void page.request('ui/initialize', {}).then(() => answers.push('second'));
      await settle();

      expect(answers).toEqual(['first']);
    });

    it('answers ui/initialize once', async () => {
      const peer = await createPeer();
      const page = await WidgetPage.openReady(peer.add());

      await expect(page.request('ui/initialize', {})).rejects.toMatchObject({ code: 'failed' });
    });

    it('loads the page again when another one has replaced it, and then stops', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      const port = page.port!;
      const { token } = page;

      page.iframe.dispatchEvent(new Event('load'));
      await settle();
      expect(port.isClosed).toBe(true);
      expect(page.token).not.toBe(token);
      expect(object.session.state).toBe('loading');

      await page.load();
      await page.connect();
      expect(object.session.state).toBe('ready');

      page.iframe.dispatchEvent(new Event('load'));
      await settle();
      expect(object.session.state).toBe('failed');
      expect(object.placeholder).toBe('failed');
      expect(logged).toHaveBeenCalledTimes(1);
    });

    it('does not take a late event of the blank page for another page', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = new WidgetPage();
      object.session.start();
      object.mount(page.iframe);
      await settle();
      const { token } = page;

      page.iframe.dispatchEvent(new Event('load'));
      await page.load();
      await page.connect();
      jest.advanceTimersByTime(60_000);
      expect(page.token).toBe(token);
      expect(object.session.state).toBe('ready');

      page.iframe.dispatchEvent(new Event('load'));
      await settle();
      expect(page.token).not.toBe(token);
    });

    it('notices another page also if the first one has loaded before its port arrived', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = new WidgetPage();
      object.session.start();
      object.mount(page.iframe);
      await settle();
      const { token } = page;
      page.iframe.dispatchEvent(new Event('load'));
      page.sendPort();
      page.notify('upmade/loaded', {});
      await page.connect();

      page.isReplaced = true;
      page.iframe.dispatchEvent(new Event('load'));
      page.notify('upmade/loaded', { check: 'guessed' });
      await settle();
      jest.advanceTimersByTime(30_000);
      await settle();
      expect(page.token).not.toBe(token);
      expect(object.session.state).toBe('loading');
    });

    it('waits for the answer of a page that is held up by the start of other widgets', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = new WidgetPage();
      object.session.start();
      object.mount(page.iframe);
      await settle();
      const { token } = page;
      const notify = jest.spyOn(page, 'notify').mockReturnValueOnce(undefined);
      await page.load();

      jest.advanceTimersByTime(20_000);
      const [answer] = notify.mock.calls;
      expect(answer[0]).toBe('upmade/loaded');
      page.notify(...answer);
      await page.connect();
      jest.advanceTimersByTime(60_000);
      await settle();
      expect(page.token).toBe(token);
      expect(object.session.state).toBe('ready');
    });

    it('loads the page again as soon as it says that another one replaces it', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      const { token } = page;
      const sendUnload = async (data: object): Promise<void> => {
        window.dispatchEvent(Object.assign(new Event('message'), { source: null, data: { type: 'upmade-widget-unload', ...data }, ports: [] }));
        await settle();
      };

      await sendUnload({ token: 'wrong' });
      expect(page.token).toBe(token);
      await sendUnload({ token });
      expect(page.token).not.toBe(token);
      await sendUnload({ token });
      expect(object.session.state).toBe('loading');
    });

    it('treats a page that never reports as a foreign one, and names a likely cause', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = new WidgetPage();
      object.session.start();
      object.mount(page.iframe);
      await settle();
      const { token } = page;

      page.iframe.dispatchEvent(new Event('load'));
      jest.advanceTimersByTime(2_000);
      await settle();
      expect(page.token).not.toBe(token);

      page.iframe.dispatchEvent(new Event('load'));
      jest.advanceTimersByTime(2_000);
      expect(object.session.state).toBe('failed');
      expect(logged.mock.calls[0][0]).toContain('content security policy');
    });

    it('stops a widget that never calls connect()', async () => {
      const peer = await createPeer();
      const object = peer.add();
      await WidgetPage.open(object);

      jest.advanceTimersByTime(30_000);
      expect(object.session.state).toBe('failed');
      expect(logged.mock.calls[0][0]).toContain('connect()');
    });

    it('stops a widget whose code can not be loaded, and tries again with reload()', async () => {
      const content = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ script: '' });
      const peer = await createPeer([createDefinition({ content })]);
      const object = peer.add();
      const page = new WidgetPage();
      object.session.start();
      object.mount(page.iframe);
      await settle();
      expect(object.session.state).toBe('failed');

      object.unmount();
      object.session.reload();
      expect(object.placeholder).toBeNull();
      expect(object.session.isRunning).toBe(true);
      object.mount(page.iframe);
      await settle();
      await page.load();
      await page.connect();
      expect(object.session.state).toBe('ready');
    });

    it('keeps the page and its connection when a synced change replaces the object', async () => {
      const [anna, ben] = [await createPeer(undefined, 'anna'), await createPeer(undefined, 'ben')];
      const { id } = anna.add();
      sync(anna, ben);
      const before = ben.widget(id)!;
      const page = await WidgetPage.openReady(before);
      const { srcdoc } = page.iframe;

      anna.moveTo(id, 500);
      sync(anna, ben);
      const after = ben.widget(id)!;

      expect(after).not.toBe(before);
      expect(after.session).toBe(before.session);
      expect(after.elementRef).toBe(page.iframe);
      expect(page.iframe.srcdoc).toBe(srcdoc);
      await expect(page.request('upmade/data/update', { patches: [{ title: 'Still here' }] })).resolves.toEqual({ patch: { title: 'Still here' } });
    });

    it('keeps the page when the board has finished opening after the widget was mounted', async () => {
      const peer = await createPeer();
      const before = peer.add();
      const page = await WidgetPage.openReady(before);
      const { srcdoc } = page.iframe;

      peer.map.loadFromYjs();
      const after = peer.widget(before.id)!;
      after.mount(page.iframe);
      await settle();

      expect(after).not.toBe(before);
      expect(page.iframe.srcdoc).toBe(srcdoc);
      await expect(page.request('upmade/data/update', { patches: [{ title: 'Still here' }] })).resolves.toEqual({ patch: { title: 'Still here' } });
    });

    it('loads the page again when the widget is registered anew, but not for the same definitions in a new list', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      const { token } = page;

      peer.engine.widgets = [definition];
      peer.core.widgetManager.update();
      await settle();
      expect(page.token).toBe(token);

      peer.engine.widgets = [createDefinition({ version: '1.1.0' })];
      peer.core.widgetManager.update();
      await settle();
      expect(page.token).not.toBe(token);
    });

    it('loads the page again when the app provides other services, but not for new functions', async () => {
      const warned = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const widget = createDefinition({ permissions: { services: { rates: { reason: 'Converts.' }, news: { reason: 'Shows news.' } } } } as Partial<UpmadeWidgetDefinition>);
      const peer = await createPeer([{ widget, services: { rates: async () => 1 } }]);
      const page = await WidgetPage.openReady(peer.add());
      const { token } = page;

      peer.engine.widgets = [{ widget, services: { rates: async () => 2 } }];
      peer.core.widgetManager.update();
      await settle();
      expect(page.token).toBe(token);

      peer.engine.widgets = [{ widget, services: { rates: async () => 2, news: async () => 3 } }];
      peer.core.widgetManager.update();
      await settle();
      expect(page.token).not.toBe(token);
      await page.load();
      expect((await page.connect()).services).toEqual(['rates', 'news']);
      warned.mockRestore();
    });

    it('can be used again after its iframe was removed', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      object.unmount();

      expect(page.port!.isClosed).toBe(true);
      expect(object.session.state).toBe('idle');
      await WidgetPage.openReady(object);
      expect(object.session.state).toBe('ready');
    });
  });

  describe('data', () => {
    it('writes updates and answers with what has changed', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);

      await expect(page.request('upmade/data/update', { patches: [{ title: 'A', items: { x: { text: 'Milk' } } }, { title: 'B' }] })).resolves.toEqual({
        patch: { title: 'B', items: { x: { text: 'Milk' } } },
      });
      await expect(page.request('upmade/data/update', { patches: [{ title: 'B' }] })).resolves.toEqual({ patch: {} });
      expect(object.data).toEqual({ title: 'B', items: { x: { text: 'Milk' } } });
      expect(page.receivedAs('upmade/data/changed')).toEqual([]);
    });

    it('refuses updates that are not valid and changes nothing', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);

      await expect(page.request('upmade/data/update', { patches: [{ title: 1 }] })).rejects.toMatchObject({ code: 'invalid', path: '/title' });
      await expect(page.request('upmade/data/update', { patches: 'x' })).rejects.toMatchObject({ code: 'invalid' });
      page.port!.postMessage('{"jsonrpc":"2.0","id":90,"method":"upmade/data/update","params":{"patches":[{"__proto__":{"title":"x"}}]}}');
      await settle();
      expect(page.received.at(-1)).toMatchObject({ id: 90, error: { data: { code: 'invalid' } } });
      expect(object.data).toEqual({ title: 'To do', items: {} });
    });

    it('reports the changes of others between the answers, in the order they were written', async () => {
      const [anna, ben] = [await createPeer(undefined, 'anna'), await createPeer(undefined, 'ben')];
      const { id } = anna.add();
      sync(anna, ben);
      const page = await WidgetPage.openReady(ben.widget(id)!);
      page.received.length = 0;

      void page.request('upmade/data/update', { patches: [{ items: { a: { text: 'A' } } }] });
      await settle();
      anna.map.updateWidgetData(id, [{ items: { b: { text: 'B' } } }]);
      sync(anna, ben);
      void page.request('upmade/data/update', { patches: [{ items: { c: { text: 'C' } } }] });
      await settle();

      const order = page.received.filter(message => message.result || message.method === 'upmade/data/changed').map(({ result, params }) => result ?? params);
      expect(order).toEqual([{ patch: { items: { a: { text: 'A' } } } }, { patch: { items: { b: { text: 'B' } } }, origin: 'remote' }, { patch: { items: { c: { text: 'C' } } } }]);
    });

    it('reports undo with its origin', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      await page.request('upmade/data/update', { patches: [{ title: 'A' }] });
      peer.core.undo();
      await settle();

      expect(page.receivedAs('upmade/data/changed')).toEqual([{ patch: { title: 'To do' }, origin: 'history' }]);
      expect(page.receivedAs('ui/notifications/host-context-changed')).toEqual([{ canRedo: true }]);
    });

    it('loads resources and refuses what the board does not offer', async () => {
      const peer = await createPeer();
      const page = await WidgetPage.openReady(peer.add());

      const { blob } = await page.request('upmade/resources/get', { name: 'words' });
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.size).toBe(7);
      await expect(page.request('upmade/resources/get', { name: 'toString' })).rejects.toMatchObject({ code: 'not-found' });
      await expect(page.request('upmade/assets/put', { blob: 'x' })).rejects.toMatchObject({ code: 'invalid' });
      await expect(page.request('ui/download-file', { name: 'x' })).rejects.toMatchObject({ code: 'invalid' });
      await expect(page.request('upmade/services/call', { name: 'toString' })).rejects.toMatchObject({ code: 'not-allowed' });
      await expect(page.request('constructor', {})).rejects.toMatchObject({ code: 'not-found' });
    });

    it('keeps the summary of the running widget', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      page.notify('upmade/summary', { text: 'x'.repeat(400) });
      await settle();

      expect(object.session.summary).toBe('x'.repeat(300));
      object.unmount();
      expect(object.session.summary).toBe('');
    });
  });

  describe('saving files', () => {
    const file = { blob: { $blob: 0 }, name: 'Trip: 1.txt' };
    let save: jest.SpyInstance;

    beforeEach(() => {
      save = jest.spyOn(UpmadeDownloadHelper, 'save').mockImplementation(() => undefined);
    });

    afterEach(() => save.mockRestore());

    const select = (peer: WidgetPeer, objects: UpmadeWidgetObject[]): void => {
      peer.core.store.state.isReady = true;
      if (objects.length > 0) {
        peer.core.selectObjects(objects);
      } else {
        peer.core.clearSelection();
      }
      peer.core.widgetManager.update();
    };

    it('downloads a file for the person who uses the widget, and for a while after', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      const download = (): Promise<unknown> => page.request('ui/download-file', file, new Blob(['Milk']));
      await expect(download()).rejects.toMatchObject({ code: 'not-allowed' });

      select(peer, [object]);
      await expect(download()).resolves.toEqual({});
      expect(save).toHaveBeenCalledWith(expect.any(Blob), 'Trip: 1.txt');

      select(peer, []);
      jest.advanceTimersByTime(59_000);
      await expect(download()).resolves.toEqual({});
      jest.advanceTimersByTime(2_000);
      await expect(download()).rejects.toMatchObject({ code: 'not-allowed' });
    });

    it('refuses more than ten files in a minute', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      select(peer, [object]);
      const download = (): Promise<unknown> => page.request('ui/download-file', file, new Blob(['Milk']));

      for (let count = 0; count < 10; count++) {
        await download();
      }
      await expect(download()).rejects.toMatchObject({ code: 'not-allowed' });
      jest.advanceTimersByTime(60_000);
      await expect(download()).resolves.toEqual({});
    });

    it.each([
      ['app', { value: {} }],
      ['agent', { reason: expect.objectContaining({ code: 'not-allowed' }) }],
    ] as const)('handles a file that an action of the %s saves', async (caller, expected) => {
      const peer = await createPeer();
      const object = peer.add();
      let saved: PromiseSettledResult<unknown>[] = [];
      const page = await WidgetPage.openReady(object, async () => {
        saved = await Promise.allSettled([page.request('ui/download-file', file, new Blob(['Milk']))]);
        return {};
      });

      await object.session.callAction('count', {}, { caller });
      expect(saved).toEqual([expect.objectContaining(expected)]);
    });
  });

  describe('context', () => {
    it('sends only what has changed', async () => {
      const peer = await createPeer();
      peer.core.store.state.isReady = true;
      const object = peer.add({ width: 300, height: 200 });
      const page = await WidgetPage.openReady(object);
      page.received.length = 0;

      peer.core.widgetManager.update();
      peer.core.themeManager.setTheme('dark');
      peer.core.widgetManager.update();
      object.width = 350;
      object.name = 'Mine';
      peer.core.widgetManager.update();
      peer.core.selectObjects([object]);
      peer.core.widgetManager.update();
      await settle();

      const changes = page.receivedAs('ui/notifications/host-context-changed');
      expect(changes).toEqual([{ theme: expect.objectContaining({ name: 'dark', isDark: true }) }, { name: 'Mine', size: { width: 350, height: 200 } }, { active: true }]);
    });

    it('lets the page move the widget only if there is no titlebar', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object);
      expect(page.windowMessages).toEqual([{ type: 'upmade-widget-drag', isDraggable: false }]);

      peer.engine.objectConfig = { hasTitlebar: false };
      peer.core.widgetManager.update();
      expect(page.windowMessages.at(-1)).toEqual({ type: 'upmade-widget-drag', isDraggable: true });
    });
  });

  describe('converting', () => {
    const newer = createDefinition({
      data: {
        version: 2,
        schema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
        initial: { name: '' },
      },
    });
    const convert: WidgetPage['answer'] = (method, { data }) => (method === 'upmade/data/convert' ? { data: { name: data.title } } : {});

    it('converts older data in the page, and stores it', async () => {
      const peer = await createPeer();
      const object = peer.add({ data: { title: 'Trip' } });
      peer.engine.widgets = [newer];
      expect(object.availability).toBe('outdated');

      const page = await WidgetPage.open(object);
      page.answer = convert;
      const { data, context } = await page.connect();
      expect(data).toEqual({ name: 'Trip' });
      expect(context.readOnly).toBe(true);

      await settle();
      const order = page.received
        .filter(({ result, method }) => result || method === 'ui/notifications/host-context-changed')
        .map(({ result, params }) => (result?.context ?? params).readOnly);
      expect(order).toEqual([true, false]);
      expect(object.data).toEqual({ name: 'Trip' });
      expect(object.availability).toBe('ready');
      await expect(page.request('upmade/data/update', { patches: [{ name: 'Later' }] })).resolves.toEqual({ patch: { name: 'Later' } });
    });

    it('is read-only until the board has everything from the others, and converts their changes too', async () => {
      const peer = await createPeer();
      const object = peer.add({ data: { title: 'Trip' } });
      peer.engine.widgets = [newer];
      let finishSync: (isSynced: boolean) => void;
      let isSynced = false;
      jest.spyOn(peer.map, 'isFullySynced', 'get').mockImplementation(() => isSynced);
      jest.spyOn(peer.map, 'whenFullySynced').mockReturnValue(new Promise(resolve => (finishSync = resolve)));

      const page = await WidgetPage.open(object);
      page.answer = convert;
      await page.connect();
      await expect(page.request('upmade/data/update', { patches: [{ name: 'x' }] })).rejects.toMatchObject({ code: 'read-only' });

      const other = await createPeer([definition], 'other');
      sync(peer, other);
      other.map.updateWidgetData(object.id, [{ title: 'Journey' }]);
      sync(other, peer);
      await settle();
      expect(page.receivedAs('upmade/data/changed')).toEqual([{ patch: { name: 'Journey' }, origin: 'remote' }]);
      expect(peer.map.getWidgetData(object.id)!.version).toBe(1);

      isSynced = true;
      finishSync!(true);
      await settle();
      expect(peer.map.getWidgetData(object.id)).toMatchObject({ version: 2, data: { name: 'Journey' } });
      expect(object.session.isReadOnly).toBe(false);
    });

    it('converts again when the stored data is replaced by that of an earlier version', async () => {
      const peer = await createPeer();
      const object = peer.add({ data: { title: 'Trip' } });
      const older = await createPeer([definition], 'older');
      // Of two changes at the same time, that of the higher number stays.
      older.doc.clientID = 2 ** 32 - 1;
      sync(peer, older);
      peer.engine.widgets = [newer];
      const page = await WidgetPage.openReady(object, convert);
      const { token } = page;
      expect(peer.map.getWidgetData(object.id)).toMatchObject({ version: 2, data: { name: 'Trip' } });

      older.core.removeObject(older.widget(object.id)!);
      older.map.undo();
      sync(older, peer);
      await settle();
      expect(peer.map.getWidgetData(object.id)!.version).toBe(1);
      expect(page.token).not.toBe(token);

      await page.load();
      const { data } = await page.connect();
      expect(data).toEqual({ name: 'Trip' });
      expect(peer.map.getWidgetData(object.id)).toMatchObject({ version: 2, data: { name: 'Trip' } });
    });

    it('stops a widget that takes too long to convert its data', async () => {
      const peer = await createPeer();
      const object = peer.add({ data: { title: 'Trip' } });
      peer.engine.widgets = [newer];
      const page = await WidgetPage.open(object);
      page.answer = () => new Promise(() => undefined);
      page.request('ui/initialize', {}).catch(() => undefined);
      await settle();

      jest.advanceTimersByTime(29_000);
      await settle();
      expect(object.session.state).toBe('loading');
      jest.advanceTimersByTime(1_000);
      await settle();
      expect(object.session.state).toBe('failed');
      expect(logged.mock.calls[0][0]).toContain('converted');
    });

    it('stops a widget that converts its data into something else than an object', async () => {
      const peer = await createPeer();
      const object = peer.add({ data: { title: 'Trip' } });
      peer.engine.widgets = [newer];
      const page = await WidgetPage.open(object);
      page.answer = () => ({ data: 'Trip' });
      void page.request('ui/initialize', {});
      await settle();

      expect(object.session.state).toBe('failed');
      expect(peer.map.getWidgetData(object.id)).toMatchObject({ version: 1, data: { title: 'Trip' } });
    });
  });

  describe('actions and exports', () => {
    it('starts the widget, waits until it is ready and writes the changes in one step', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const result = object.session.callAction('add', { text: 'Milk' }, { caller: 'app' });
      expect(object.session.isRunning).toBe(true);

      const answer = jest.fn((_method: string, params: any) => ({
        structuredContent: { id: 'a' },
        patches: [{ items: { a: { text: params.arguments.text } } }, { title: 'Shopping' }],
      }));
      const page = await WidgetPage.openReady(object, answer);

      await expect(result).resolves.toEqual({ id: 'a' });
      expect(answer).toHaveBeenCalledWith('tools/call', { name: 'add', arguments: { text: 'Milk' }, caller: 'app' });
      expect(object.data).toEqual({ title: 'Shopping', items: { a: { text: 'Milk' } } });
      expect(page.receivedAs('upmade/data/changed')).toEqual([{ patch: { title: 'Shopping', items: { a: { text: 'Milk' } } }, origin: 'user' }]);

      peer.core.undo();
      expect(object.data).toEqual({ title: 'To do', items: {} });
    });

    it.each([
      ['an unknown action', 'toString', {}, {}, 'not-found'],
      ['input that does not match', 'add', { text: 1 }, {}, 'invalid'],
      ['output that does not match', 'add', { text: 'x' }, { structuredContent: { id: 1 }, patches: [{ title: 'x' }] }, 'failed'],
      ['missing output', 'add', { text: 'x' }, { patches: [{ title: 'x' }] }, 'failed'],
      ['changes that are not valid', 'add', { text: 'x' }, { structuredContent: { id: 'a' }, patches: [{ title: 'x' }, { title: 1 }] }, 'invalid'],
      ['changes of an action that only reads', 'count', {}, { patches: [{ title: 'x' }] }, 'read-only'],
      ['an error of the action', 'add', { text: 'x' }, { isError: true, message: 'Full.', patches: [{ title: 'x' }] }, 'failed'],
    ])('rejects %s and changes nothing', async (_what, name, input, answer, code) => {
      const peer = await createPeer();
      const object = peer.add();
      await WidgetPage.openReady(object, () => answer);

      await expect(object.session.callAction(name, input)).rejects.toMatchObject({ name: 'UpmadeWidgetError', code });
      expect(object.data).toEqual({ title: 'To do', items: {} });
    });

    it('gives up when the caller cancels or the action takes too long, and tells the page', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object, () => new Promise(() => undefined));
      const controller = new AbortController();

      const cancelled = object.session.callAction('count', {}, { signal: controller.signal });
      await settle();
      controller.abort(new Error('not needed'));
      await expect(cancelled).rejects.toThrow('not needed');

      const slow = object.session.callAction('count', {});
      await settle();
      jest.advanceTimersByTime(30_000);
      await expect(slow).rejects.toMatchObject({ code: 'failed', message: 'The widget took too long.' });
      await settle();
      expect(page.receivedAs('notifications/cancelled')).toEqual([{ requestId: 1 }, { requestId: 2 }]);
    });

    it('rejects what is running when the widget is removed', async () => {
      const peer = await createPeer();
      const object = peer.add();
      await WidgetPage.openReady(object, () => new Promise(() => undefined));
      const call = object.session.callAction('count', {});
      await settle();
      peer.core.removeObject(object);
      peer.core.widgetManager.update();

      await expect(call).rejects.toMatchObject({ code: 'gone' });
    });

    it('rejects a widget that can not be used here', async () => {
      const peer = await createPeer();
      const object = peer.add();
      peer.engine.widgets = [];

      await expect(object.session.callAction('add', { text: 'x' })).rejects.toMatchObject({ code: 'not-found' });
      await expect(object.session.runExport('txt')).rejects.toMatchObject({ code: 'not-found' });
    });

    it('returns the file of an export', async () => {
      const peer = await createPeer();
      const object = peer.add();
      const page = await WidgetPage.openReady(object, () => ({ blob: new Blob(['Milk']) }));

      object.name = 'Trip: 1';
      const file = await object.session.runExport('txt');
      expect(file.size).toBe(4);
      expect(file.name).toBe('Trip- 1.txt');
      await expect(object.session.runExport('pdf')).rejects.toMatchObject({ code: 'not-found' });
      page.answer = () => ({ blob: 'Milk' });
      await expect(object.session.runExport('txt')).rejects.toMatchObject({ code: 'failed' });
    });
  });
});
