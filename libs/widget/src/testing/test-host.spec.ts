import { connect, type UpmadeWidgetClient, type UpmadeWidgetClientOptions } from '../client';
import { defineWidget } from '../define-widget';
import { UPMADE_WIDGET_PORT } from '../protocol';
import { type Checklist, checklistConfig, checklistWidget } from '../test-utils/checklist';
import { createTestHost, type UpmadeWidgetTestHost, type UpmadeWidgetTestHostOptions } from './test-host';

let host: UpmadeWidgetTestHost<Checklist>;

const actions: UpmadeWidgetClientOptions<Checklist>['actions'] = {
  async add_items({ texts }, { data }) {
    for (const text of texts) {
      void data.update({ items: { [text.toLowerCase()]: { text, done: false, order: 9 } } });
      await Promise.resolve();
    }
    if (texts.includes('')) {
      throw new Error('A task needs a text.');
    }
    return { added: texts.length };
  },
  count: (_input, { data }) => ({ items: Object.keys(data.get().items).length }),
};

async function start(
  options?: UpmadeWidgetTestHostOptions<Checklist>,
  clientOptions: UpmadeWidgetClientOptions<Checklist> = { actions },
  definition = checklistWidget,
): Promise<UpmadeWidgetClient<Checklist>> {
  host = createTestHost(definition, options);
  const widget = await connect<Checklist>(clientOptions);
  widget.ready();
  return widget;
}

/** Leaves one port for `connect()`, like the board's start script, and returns the other. */
function openChannel(): MessagePort {
  const { port1, port2 } = new MessageChannel();
  (globalThis as { [key: symbol]: unknown })[Symbol.for(UPMADE_WIDGET_PORT)] = port2;
  return port1 as unknown as MessagePort;
}

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  host.dispose();
  jest.restoreAllMocks();
});

describe('createTestHost', () => {
  it('starts with the initial data and what the test adds to it', async () => {
    const widget = await start({ data: { items: { b: { text: 'Bread', done: true, order: 2 } } } });
    expect(widget.data.get()).toEqual({
      title: 'To do',
      items: { a: { text: 'Milk', done: false, order: 1 }, b: { text: 'Bread', done: true, order: 2 } },
    });
    expect(widget.context).toMatchObject({ locale: 'en', name: 'Checklist', readOnly: false, active: true });
  });

  it('receives updates and sends those of others', async () => {
    const widget = await start();
    const origins: string[] = [];
    widget.data.subscribe(({ origin }) => origins.push(origin));
    await widget.data.update({ title: 'Mine' });
    expect(host.data.title).toBe('Mine');
    host.update({ title: 'Theirs' });
    host.update({ title: 'Agent' }, 'agent');
    await host.settled();
    expect(widget.data.get().title).toBe('Agent');
    expect(origins).toEqual(['self', 'remote', 'agent']);
  });

  it('sends changes from before the connection', async () => {
    host = createTestHost(checklistWidget);
    host.update({ title: 'Early' });
    host.setContext({ locale: 'de' });
    const connecting = connect<Checklist>();
    await Promise.resolve();
    host.update({ title: 'Just in time' });
    host.setContext({ name: 'New' });
    const widget = await connecting;
    await host.settled();
    expect(widget.data.get().title).toBe('Just in time');
    expect(widget.context).toMatchObject({ locale: 'de', name: 'New' });
  });

  it('refuses what `validate` refuses, for everybody', async () => {
    const widget = await start({
      validate: ({ title }) => (title.length > 5 ? { path: '/title', message: 'Too long' } : undefined),
    });
    await expect(widget.data.update({ title: 'Too long' })).rejects.toMatchObject({ code: 'invalid', path: '/title' });
    expect(widget.data.get().title).toBe('To do');
    expect(() => host.update({ title: 'Too long' })).toThrow('Too long');
    expect(host.data.title).toBe('To do');
  });

  it('refuses updates on a read-only board', async () => {
    const widget = await start();
    host.setContext({ readOnly: true });
    // The page doesn't know yet.
    await expect(widget.data.update({ title: 'A' })).rejects.toMatchObject({ code: 'read-only' });
    await expect(host.callAction('add_items', { texts: ['A'] })).rejects.toMatchObject({ code: 'read-only' });
    await expect(host.callAction('count', {})).resolves.toEqual({ items: 1 });
  });

  it('undoes and redoes updates of the person and the app, not of others', async () => {
    const widget = await start();
    await widget.data.update({ title: 'Mine' });
    await widget.data.update({ items: { b: { text: 'Rate', done: false, order: 1 } } }, { history: false });
    host.update({ items: { a: { done: true } } });
    host.update({ items: { a: { text: 'App' } } }, 'user');
    await host.settled();
    expect(widget.context).toMatchObject({ canUndo: true, canRedo: false });
    widget.undo();
    await host.settled();
    expect(host.data.items['a']).toEqual({ text: 'Milk', done: true, order: 1 });
    widget.undo();
    await host.settled();
    expect(widget.data.get().title).toBe('To do');
    expect(widget.data.get().items['b']!.text).toBe('Rate');
    expect(widget.context).toMatchObject({ canUndo: false, canRedo: true });
    widget.redo();
    await host.settled();
    expect(host.data.title).toBe('Mine');
  });

  describe('callAction', () => {
    it('writes the changes of an action in one step and returns its result', async () => {
      const widget = await start();
      const changes: unknown[] = [];
      widget.data.subscribe(({ patch, origin }) => changes.push([patch, origin]));
      await expect(host.callAction('add_items', { texts: ['B', 'C'] }, { caller: 'app' })).resolves.toEqual({
        added: 2,
      });
      expect(Object.keys(host.data.items)).toEqual(['a', 'b', 'c']);
      await host.settled();
      const added = (text: string) => ({ text, done: false, order: 9 });
      expect(changes).toEqual([[{ items: { b: added('B'), c: added('C') } }, 'user']]);
      host.undo();
      expect(Object.keys(host.data.items)).toEqual(['a']);
    });

    it('rejects with the handler’s message and writes nothing', async () => {
      await start();
      await expect(host.callAction('add_items', { texts: ['B', ''] })).rejects.toThrow('A task needs a text.');
      expect(Object.keys(host.data.items)).toEqual(['a']);
    });

    it('rejects if the result isn’t valid', async () => {
      await start({ validate: ({ items }) => (Object.keys(items).length > 1 ? 'Too many' : undefined) });
      await expect(host.callAction('add_items', { texts: ['B'] })).rejects.toMatchObject({ code: 'invalid' });
      expect(Object.keys(host.data.items)).toEqual(['a']);
    });

    it('refuses changes of an action with readOnlyHint', async () => {
      await start(
        {},
        { actions: { ...actions, count: (_input, { data }) => (void data.update({ title: 'x' }), { items: 1 }) } },
      );
      await expect(host.callAction('count', {})).rejects.toThrow('"count" must not change the data.');
      expect(host.data.title).toBe('To do');
    });

    it('waits until the widget is ready', async () => {
      host = createTestHost(checklistWidget);
      const result = host.callAction('count', {});
      const widget = await connect<Checklist>({ actions });
      await host.settled();
      const settled = jest.fn();
      void result.then(settled);
      await Promise.resolve();
      expect(settled).not.toHaveBeenCalled();
      widget.ready();
      await expect(result).resolves.toEqual({ items: 1 });
    });

    it('stops an action that takes longer than its timeoutMs', async () => {
      let signal!: AbortSignal;
      await start(
        {},
        { actions: { ...actions, count: (_input, context) => ((signal = context.signal), new Promise(() => {})) } },
      );
      await expect(host.callAction('count', {})).rejects.toThrow('The widget took too long.');
      await host.settled();
      expect(signal.aborted).toBe(true);
    });

    it('stops with the given signal', async () => {
      await start({}, { actions: { ...actions, count: () => new Promise(() => {}) } });
      const signal = AbortSignal.timeout(20);
      await expect(host.callAction('count', {}, { signal })).rejects.toMatchObject({ name: 'TimeoutError' });
      await expect(host.callAction('count', {}, { signal })).rejects.toMatchObject({ name: 'TimeoutError' });
    });
  });

  it('runs exports', async () => {
    await start({}, { actions, exports: { txt: ({ data }) => new Blob([data.title]) } });
    const blob = await host.runExport('txt');
    await expect(blob.text()).resolves.toBe('To do');
  });

  it('provides resources, assets, downloads and the summary', async () => {
    const widget = await start({ resources: { words: 'a b' } });
    await expect(widget.resources.load('words')).resolves.toEqual(new TextEncoder().encode('a b'));
    await expect(widget.resources.load('code')).rejects.toMatchObject({ code: 'not-found' });
    const reference = await widget.assets.put(new Blob(['image']));
    await expect(host.assets.get(reference.$asset)!.text()).resolves.toBe('image');
    host.assets.set('given', new Blob(['given']));
    await expect((await widget.assets.get({ $asset: 'given' })).text()).resolves.toBe('given');
    await expect(widget.assets.get({ $asset: 'missing' })).rejects.toMatchObject({ code: 'not-found' });
    await widget.files.save(new Blob(['x']), 'list.txt');
    expect(host.downloads).toEqual([{ name: 'list.txt', blob: expect.any(Blob) }]);
    widget.setSummary('1 task');
    await host.settled();
    expect(host.summary).toBe('1 task');
  });

  it('loads the resources of a built definition', async () => {
    const { entry: _entry, ...config } = checklistConfig;
    const built = {
      ...config,
      version: '1.0.0',
      content: async () => ({ script: '' }),
      resources: { words: async () => 'built' },
    };
    const widget = await start({}, {}, defineWidget<Checklist>(built as never));
    await expect(widget.resources.load('words')).resolves.toEqual(new TextEncoder().encode('built'));
  });

  it('imports scripts that the test passes as functions', async () => {
    const load = jest.fn(async () => ({ count: (text: string) => text.length }));
    const widget = await start({ resources: { code: load } });
    const code = await widget.resources.import('code');
    expect(code.count('abc')).toBe(3);
    await widget.resources.import('code');
    expect(load).toHaveBeenCalledTimes(1);
    await expect(widget.resources.load('code')).rejects.toThrow('"code" is a function in this test');
    await expect(widget.resources.import('words')).rejects.toThrow(
      'The definition isn\'t built, so createTestHost() needs the resource "words" in "resources".',
    );
  });

  it('tells the test about every change of the data', async () => {
    const widget = await start();
    const titles: string[] = [];
    const stop = host.onDataChange(({ title }) => titles.push(title));
    await widget.data.update({ title: 'Mine' });
    await widget.data.update({ title: 'Mine' });
    host.update({ title: 'Theirs' });
    host.undo();
    await host.callAction('add_items', { texts: ['Bread'] });
    stop();
    host.update({ title: 'Later' });
    expect(titles).toEqual(['Mine', 'Theirs', 'Theirs']);
  });

  it('provides services and tells them who calls', async () => {
    const translate = jest.fn(async ({ text }: { text: string }) => ({ text: text.toUpperCase() }));
    const widget = await start(
      { services: { translate } },
      {
        actions: {
          ...actions,
          count: async () => (await widget.services.call('translate', { text: 'b' }), { items: 1 }),
        },
      },
    );
    await expect(widget.services.call('translate', { text: 'a' })).resolves.toEqual({ text: 'A' });
    await host.callAction('count', {});
    expect(translate.mock.calls.map(([input, { caller }]: any) => [input, caller])).toEqual([
      [{ text: 'a' }, 'user'],
      [{ text: 'b' }, 'agent'],
    ]);
    await expect(widget.services.call('other' as never, {} as never)).rejects.toMatchObject({ code: 'not-allowed' });
  });

  describe('with data of an older version', () => {
    const definition = defineWidget<Checklist>({
      ...checklistConfig,
      data: { ...checklistConfig.data, version: 2 },
    });
    const migrations = { 2: ({ name, ...data }: any) => ({ ...data, title: name }) };

    it('runs the migrations and is read-only until the widget has the data', async () => {
      const readOnly: boolean[] = [];
      host = createTestHost(definition, {
        data: { name: 'Old', items: {} } as never,
        dataVersion: 1,
        port: openChannel(),
      });
      const widget = await connect<Checklist>({ migrations });
      readOnly.push(widget.context.readOnly);
      widget.onContextChange(context => readOnly.push(context.readOnly));
      await host.settled();
      expect(readOnly).toEqual([true, false]);
      expect(widget.data.get()).toEqual({ title: 'Old', items: {} });
      expect(host.data).toEqual({ title: 'Old', items: {} });
    });

    it('fails to connect if a migration fails', async () => {
      host = createTestHost(definition, { data: {}, dataVersion: 1 });
      await expect(connect()).rejects.toThrow('The data could not be converted to version 2.');
    });

    it('converts samples without changing the data', async () => {
      await start({}, { migrations }, definition);
      await expect(host.convert({ name: 'Old', items: {} }, 1)).resolves.toEqual({ title: 'Old', items: {} });
      expect(host.data.title).toBe('To do');
    });

    it('refuses data of a newer version', () => {
      expect(() => createTestHost(definition, { dataVersion: 3 })).toThrow('only knows versions up to 2');
    });
  });

  describe('without a widget', () => {
    beforeEach(() => void jest.useFakeTimers());
    afterEach(() => void jest.useRealTimers());

    it('says why nothing happens', async () => {
      host = createTestHost(checklistWidget);
      const waiting = Promise.allSettled([host.ready(), host.callAction('count', {}), host.runExport('txt')]);
      await jest.advanceTimersByTimeAsync(3000);
      for (const result of await waiting) {
        expect(result).toMatchObject({ reason: { message: expect.stringMatching(/^No widget has called connect\(\)/) } });
      }
    });

    it('waits longer if a widget has connected', async () => {
      host = createTestHost(checklistWidget);
      const ready = host.ready();
      await jest.advanceTimersByTimeAsync(2000);
      const widget = await connect<Checklist>();
      await jest.advanceTimersByTimeAsync(5000);
      widget.ready();
      await expect(ready).resolves.toBeUndefined();
    });
  });

  it('works over the port of a real iframe', async () => {
    host = createTestHost(checklistWidget, { port: openChannel() });
    const widget = await connect<Checklist>({ actions, exports: { txt: ({ data }) => new Blob([data.title]) } });
    widget.ready();
    await widget.data.update({ title: 'Mine' });
    await expect(host.callAction('add_items', { texts: ['B'] })).resolves.toEqual({ added: 1 });
    await expect((await host.runExport('txt')).text()).resolves.toBe('Mine');
    await host.settled();
    expect(widget.data.get()).toEqual(host.data);
  });

  it('removes its port if nobody took it', () => {
    host = createTestHost(checklistWidget);
    expect(Symbol.for('upmade.widget.port') in globalThis).toBe(true);
    host.dispose();
    expect(Symbol.for('upmade.widget.port') in globalThis).toBe(false);
  });
});
